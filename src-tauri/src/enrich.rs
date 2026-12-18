//! Enriquecimento de metadados pelo MusicBrainz (base aberta e colaborativa, dados CC0).
//! Regras do serviço: no máximo 1 requisição por segundo e User-Agent identificando o aplicativo.
//! Só são gravados dados com evidência: gravação encontrada com pontuação alta e artista coincidente
//! (pelo nome creditado ou por um nome alternativo cadastrado do artista).
//!
//! Estilos vêm de três níveis, do mais específico ao mais geral, cada um com sua confiança:
//! gravação → álbum (release group) → artista. Em cada nível usamos os gêneros curados e as tags da
//! comunidade (as tags só contam se a taxonomia do app as reconhece como estilo).

use crate::db::repo::AttributeRow;
use crate::db::Db;
use crate::error::{AppError, AppResult};
use rusqlite::params;
use serde::Deserialize;
use std::collections::HashMap;
use std::time::{Duration, Instant};

const MB: &str = "https://musicbrainz.org/ws/2";
pub const MB_USER_AGENT: &str = concat!("AVM/", env!("CARGO_PKG_VERSION"), " (desktop music player; https://musicbrainz.org/doc/MusicBrainz_API)");
pub const SOURCE: &str = "musicbrainz";

#[derive(Deserialize, Debug)]
struct SearchResp {
    recordings: Vec<Recording>,
}
#[derive(Deserialize, Debug, Clone)]
pub struct Recording {
    id: String,
    score: Option<u32>,
    title: String,
    #[serde(rename = "artist-credit", default)]
    artist_credit: Vec<Credit>,
    #[serde(default)]
    releases: Vec<Release>,
    #[serde(rename = "first-release-date")]
    first_release_date: Option<String>,
    #[serde(default)]
    genres: Vec<Genre>,
    #[serde(default)]
    tags: Vec<Genre>,
}
#[derive(Deserialize, Debug, Clone)]
struct Credit {
    name: String,
    artist: ArtistRef,
    joinphrase: Option<String>,
}
#[derive(Deserialize, Debug, Clone)]
struct ArtistRef {
    id: String,
    name: String,
}
#[derive(Deserialize, Debug, Clone)]
struct Release {
    id: String,
    title: String,
    date: Option<String>,
    status: Option<String>,
    #[serde(rename = "release-group")]
    release_group: Option<ReleaseGroup>,
}
#[derive(Deserialize, Debug, Clone)]
struct ReleaseGroup {
    id: String,
    #[serde(rename = "primary-type")]
    primary_type: Option<String>,
    #[serde(rename = "secondary-types", default)]
    secondary_types: Vec<String>,
}
#[derive(Deserialize, Debug, Clone)]
struct Genre {
    name: String,
    count: Option<i64>,
}
#[derive(Deserialize, Debug, Clone, Default)]
pub struct Tagged {
    #[serde(default)]
    genres: Vec<Genre>,
    #[serde(default)]
    tags: Vec<Genre>,
}
#[derive(Deserialize, Debug, Clone, Default)]
pub struct ArtistInfo {
    #[serde(default)]
    name: String,
    #[serde(rename = "sort-name", default)]
    sort_name: String,
    #[serde(default)]
    aliases: Vec<Alias>,
    #[serde(default)]
    genres: Vec<Genre>,
    #[serde(default)]
    tags: Vec<Genre>,
}
#[derive(Deserialize, Debug, Clone)]
struct Alias {
    name: String,
}

/// Algoritmo de identificação: ao mudar, as faixas são identificadas de novo (sem apagar o que já existe).
pub const ENRICH_VERSION: i64 = 2;

/// Estilos de uma gravação já com os níveis superiores (álbum e artista) consultados.
#[derive(Default, Debug, Clone)]
pub struct Context {
    pub release_group: Option<Tagged>,
    pub artist: Option<ArtistInfo>,
}

pub fn norm(s: &str) -> String {
    s.to_lowercase().chars().filter(|c| c.is_alphanumeric()).collect()
}

fn lucene_escape(s: &str) -> String {
    let mut o = String::new();
    for c in s.chars() {
        if "+-&|!(){}[]^\"~*?:\\/".contains(c) {
            o.push('\\');
        }
        o.push(c);
    }
    o
}

fn names_match(a: &str, b: &str) -> bool {
    let (a, b) = (norm(a), norm(b));
    if a.is_empty() || b.is_empty() {
        return false;
    }
    // contém só vale para nomes não muito curtos (evita "MC" casar com qualquer "MC Fulano")
    a == b || (a.len().min(b.len()) >= 4 && (a.contains(&b) || b.contains(&a)))
}

fn title_match(rec: &str, wanted: &str) -> bool {
    let (t, w) = (norm(rec), norm(wanted));
    !t.is_empty() && (t == w || (t.len() >= 3 && (w.starts_with(&t) || t.starts_with(&w))))
}

/// Escolhe a melhor gravação: pontuação ≥ 90, título coincidente e artista coincidente com o informado.
/// `aliases` traz nomes alternativos conhecidos por id de artista (ex.: "Linkin Park" ⇄ "リンキン・パーク").
pub fn pick<'a>(recs: &'a [Recording], artist: &str, title: &str, aliases: &HashMap<String, Vec<String>>) -> Option<&'a Recording> {
    recs.iter()
        .filter(|r| r.score.unwrap_or(0) >= 90)
        .filter(|r| title_match(&r.title, title))
        .filter(|r| {
            r.artist_credit.iter().any(|c| {
                names_match(&c.name, artist)
                    || names_match(&c.artist.name, artist)
                    || aliases.get(&c.artist.id).map(|al| al.iter().any(|n| names_match(n, artist))).unwrap_or(false)
            })
        })
        .max_by_key(|r| r.score.unwrap_or(0))
}

/// Gravações com título coincidente cujo artista ainda não foi reconhecido (candidatas a checar pelos nomes alternativos).
pub fn alias_candidates(recs: &[Recording], title: &str) -> Vec<String> {
    let mut ids: Vec<String> = Vec::new();
    for r in recs.iter().filter(|r| r.score.unwrap_or(0) >= 95 && title_match(&r.title, title)) {
        if let Some(c) = r.artist_credit.first() {
            if !ids.contains(&c.artist.id) {
                ids.push(c.artist.id.clone());
            }
        }
    }
    ids.truncate(3);
    ids
}

/// Álbum de origem: prefere lançamento oficial do tipo Album sem tipos secundários (coletânea, ao vivo…), o mais antigo.
fn best_release(r: &Recording) -> Option<&Release> {
    let rank = |x: &Release| {
        let rg = x.release_group.as_ref();
        let pt = rg.and_then(|g| g.primary_type.as_deref()).unwrap_or("");
        let secondary = rg.map(|g| !g.secondary_types.is_empty()).unwrap_or(true);
        let official = x.status.as_deref() == Some("Official");
        (if pt == "Album" { 0 } else if pt == "EP" { 1 } else if pt == "Single" { 2 } else { 3 }, secondary as u8, !official as u8, x.date.clone().filter(|d| !d.is_empty()).unwrap_or_else(|| "9999".into()))
    };
    r.releases.iter().min_by_key(|x| rank(x))
}

fn year_of(d: &str) -> Option<i64> {
    d.get(0..4)?.parse().ok()
}

/// Converte a gravação em atributos com origem, confiança e validação.
pub fn to_attributes(video_id: &str, r: &Recording, ctx: &Context) -> Vec<AttributeRow> {
    let mut out = Vec::new();
    let a = |kind: &str, value: String, extra: serde_json::Value, confidence: f64| AttributeRow {
        video_id: video_id.into(), kind: kind.into(), value, extra, source: SOURCE.into(), confidence, validation: "validated".into(),
    };
    out.push(a("title", r.title.clone(), serde_json::json!({ "mbid": r.id }), 0.95));
    for (i, c) in r.artist_credit.iter().enumerate() {
        let prev_join = if i == 0 { None } else { r.artist_credit[i - 1].joinphrase.as_deref() };
        let featured = prev_join.map(|j| { let j = j.to_lowercase(); j.contains("feat") || j.contains("ft.") || j.contains("with") }).unwrap_or(false);
        out.push(a("artist", c.artist.id.clone(), serde_json::json!({ "name": c.artist.name, "role": if featured { "featured" } else { "primary" } }), 0.95));
    }
    if let Some(rel) = best_release(r) {
        let key = rel.release_group.as_ref().map(|g| g.id.clone()).unwrap_or_else(|| rel.id.clone());
        let kind = rel.release_group.as_ref().and_then(|g| g.primary_type.clone());
        out.push(a("album", key, serde_json::json!({ "name": rel.title, "type": kind }), 0.85));
    }
    if let Some(y) = r.first_release_date.as_deref().and_then(year_of) {
        out.push(a("year", y.to_string(), serde_json::json!({ "date": r.first_release_date }), 0.9));
    }
    for g in genre_attributes(r, ctx) {
        out.push(a("genre", g.0, g.1, g.2));
    }
    out
}

/// Estilos combinados dos três níveis. Confiança-base: gravação 0,85 · álbum 0,8 · artista 0,65;
/// tags da comunidade valem 85% de um gênero curado do mesmo nível; dentro do nível, o peso segue os votos.
/// Um estilo citado em mais de um nível fica com a maior confiança. No máximo 8 estilos.
pub fn genre_attributes(r: &Recording, ctx: &Context) -> Vec<(String, serde_json::Value, f64)> {
    let mut best: HashMap<String, (f64, serde_json::Value)> = HashMap::new();
    let mut level = |name: &str, genres: &[Genre], tags: &[Genre], base: f64| {
        for (list, is_tag) in [(genres, false), (tags, true)] {
            let max = list.iter().map(|g| g.count.unwrap_or(1)).max().unwrap_or(1).max(1) as f64;
            for g in list {
                let votes = g.count.unwrap_or(1);
                if is_tag && votes < 1 {
                    continue; // tags com voto negativo/zero
                }
                let conf = base * if is_tag { 0.85 } else { 1.0 } * (0.5 + 0.5 * (votes as f64 / max));
                if conf < 0.35 {
                    continue;
                }
                let key = g.name.to_lowercase();
                let extra = serde_json::json!({ "votes": votes, "level": name, "tag": is_tag });
                let e = best.entry(key).or_insert((0.0, extra.clone()));
                if conf > e.0 {
                    *e = (conf, extra);
                }
            }
        }
    };
    level("recording", &r.genres, &r.tags, 0.85);
    if let Some(rg) = &ctx.release_group {
        level("release-group", &rg.genres, &rg.tags, 0.8);
    }
    if let Some(ar) = &ctx.artist {
        level("artist", &ar.genres, &ar.tags, 0.65);
    }
    let mut v: Vec<(String, serde_json::Value, f64)> = best.into_iter().map(|(k, (c, e))| (k, e, (c * 100.0).round() / 100.0)).collect();
    // gêneros curados antes de tags com a mesma confiança; depois por nome (estável)
    v.sort_by(|a, b| b.2.partial_cmp(&a.2).unwrap().then(a.1["tag"].as_bool().cmp(&b.1["tag"].as_bool())).then(a.0.cmp(&b.0)));
    v.truncate(8);
    v
}

/// Nomes alternativos do artista (nome, nome de ordenação e aliases cadastrados).
pub fn artist_names(a: &ArtistInfo) -> Vec<String> {
    let mut v = vec![a.name.clone(), a.sort_name.clone()];
    v.extend(a.aliases.iter().map(|x| x.name.clone()));
    v.retain(|x| !x.is_empty());
    v
}

pub struct MusicBrainz {
    http: reqwest::Client,
    last: tokio::sync::Mutex<Instant>,
}

impl MusicBrainz {
    pub fn new() -> AppResult<Self> {
        let http = reqwest::Client::builder().user_agent(MB_USER_AGENT).timeout(Duration::from_secs(20)).build().map_err(|e| AppError::Msg(e.to_string()))?;
        Ok(Self { http, last: tokio::sync::Mutex::new(Instant::now() - Duration::from_secs(2)) })
    }

    async fn get<T: for<'de> Deserialize<'de>>(&self, url: &str, q: &[(&str, &str)]) -> AppResult<T> {
        for attempt in 0..4u32 {
            {
                let mut last = self.last.lock().await;
                let wait = Duration::from_millis(1100).saturating_sub(last.elapsed());
                tokio::time::sleep(wait).await;
                *last = Instant::now();
            }
            let resp = self.http.get(url).query(q).query(&[("fmt", "json")]).send().await.map_err(|e| AppError::Msg(format!("MusicBrainz: {}", e.without_url())))?;
            if resp.status().as_u16() == 503 || resp.status().as_u16() == 429 {
                tokio::time::sleep(Duration::from_secs(2u64.pow(attempt + 1))).await;
                continue;
            }
            if !resp.status().is_success() {
                return Err(AppError::Msg(format!("MusicBrainz: HTTP {}", resp.status())));
            }
            return resp.json::<T>().await.map_err(|e| AppError::Msg(format!("MusicBrainz: resposta inesperada ({e})")));
        }
        Err(AppError::Msg("MusicBrainz indisponível no momento.".into()))
    }

    /// Procura a gravação. 1ª tentativa: título + artista. Se não achar, procura só pelo título e confere
    /// o artista pelos nomes alternativos cadastrados (até 3 artistas). `artists` guarda as consultas de artista.
    pub async fn find(&self, artist: &str, title: &str, artists: &mut HashMap<String, ArtistInfo>) -> AppResult<Option<Recording>> {
        let none: HashMap<String, Vec<String>> = HashMap::new();
        let query = format!("recording:\"{}\" AND artist:\"{}\"", lucene_escape(title), lucene_escape(artist));
        let r: SearchResp = self.get(&format!("{MB}/recording"), &[("query", &query), ("limit", "10")]).await?;
        let mut best = pick(&r.recordings, artist, title, &none).cloned();
        if best.is_none() {
            let q2 = format!("recording:\"{}\"", lucene_escape(title));
            let r2: SearchResp = self.get(&format!("{MB}/recording"), &[("query", &q2), ("limit", "25")]).await?;
            let mut aliases: HashMap<String, Vec<String>> = HashMap::new();
            for id in alias_candidates(&r2.recordings, title) {
                let info = self.artist(&id, artists).await?;
                aliases.insert(id, artist_names(&info));
            }
            best = pick(&r2.recordings, artist, title, &aliases).cloned();
        }
        let Some(best) = best else { return Ok(None) };
        // detalhes: gêneros e tags da gravação, lançamentos completos
        let full: Recording = self.get(&format!("{MB}/recording/{}", best.id), &[("inc", "artist-credits+releases+release-groups+genres+tags")]).await?;
        Ok(Some(Recording { score: best.score, ..full }))
    }

    /// Artista com gêneros, tags e nomes alternativos (com cache por execução).
    pub async fn artist(&self, mbid: &str, cache: &mut HashMap<String, ArtistInfo>) -> AppResult<ArtistInfo> {
        if let Some(a) = cache.get(mbid) {
            return Ok(a.clone());
        }
        let a: ArtistInfo = self.get(&format!("{MB}/artist/{mbid}"), &[("inc", "genres+tags+aliases")]).await?;
        cache.insert(mbid.to_string(), a.clone());
        Ok(a)
    }

    pub async fn release_group(&self, mbid: &str) -> AppResult<Tagged> {
        self.get(&format!("{MB}/release-group/{mbid}"), &[("inc", "genres+tags")]).await
    }

    /// Contexto de estilos para a gravação: álbum escolhido e artista principal.
    pub async fn context(&self, r: &Recording, artists: &mut HashMap<String, ArtistInfo>) -> Context {
        let mut ctx = Context::default();
        if let Some(rg) = best_release(r).and_then(|x| x.release_group.as_ref()) {
            ctx.release_group = self.release_group(&rg.id).await.ok();
        }
        if let Some(c) = r.artist_credit.first() {
            ctx.artist = self.artist(&c.artist.id, artists).await.ok();
        }
        ctx
    }
}

/// Quando o algoritmo de identificação melhora, todas as curtidas voltam para a fila de identificação.
/// Nada é apagado: os atributos atuais do MusicBrainz só são substituídos quando a nova consulta encontra a gravação.
pub fn upgrade_if_needed(db: &Db) -> AppResult<bool> {
    let current = db.setting_get("enrich.version")?.and_then(|v| v.as_i64()).unwrap_or(1);
    if current >= ENRICH_VERSION {
        return Ok(false);
    }
    {
        let c = db.conn.lock().unwrap();
        c.execute("UPDATE tracks SET enriched_at=NULL WHERE liked=1", [])?;
    }
    db.setting_set("enrich.version", &serde_json::json!(ENRICH_VERSION))?;
    Ok(true)
}

/// Faixas aguardando enriquecimento: curtidas, prováveis músicas e com artista/título identificados.
pub fn pending(db: &Db, limit: i64) -> AppResult<Vec<(String, String, String)>> {
    let c = db.conn.lock().unwrap();
    let mut st = c.prepare(
        r#"SELECT t.video_id,
                  (SELECT json_extract(extra,'$.name') FROM track_attributes a WHERE a.video_id=t.video_id AND a.kind='artist' AND a.source LIKE 'youtube%' AND json_extract(extra,'$.role')='primary' ORDER BY confidence DESC LIMIT 1),
                  (SELECT value FROM track_attributes a WHERE a.video_id=t.video_id AND a.kind='title' AND a.source LIKE 'youtube%' ORDER BY confidence DESC LIMIT 1)
           FROM tracks t
           WHERE t.liked=1 AND t.available=1 AND t.enriched_at IS NULL
             AND (t.music_class IN ('music_high','music_probable','unknown') OR t.user_override='music')
             AND COALESCE(t.user_override,'') <> 'not_music'
           ORDER BY t.liked_at DESC LIMIT ?1"#,
    )?;
    let rows = st.query_map(params![limit], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?, r.get::<_, Option<String>>(2)?)))?;
    Ok(rows.filter_map(|r| r.ok()).filter_map(|(v, a, t)| Some((v, a?, t?))).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> Vec<Recording> {
        serde_json::from_str::<SearchResp>(r#"{"recordings":[
          {"id":"r-live","score":95,"title":"Numb","artist-credit":[{"name":"Linkin Park","artist":{"id":"lp","name":"Linkin Park"}}],
           "releases":[{"id":"x","title":"Live in Texas","date":"2003-11-18","status":"Official","release-group":{"id":"rg-live","primary-type":"Album","secondary-types":["Live"]}}]},
          {"id":"r-main","score":100,"title":"Numb","first-release-date":"2003-03-24","artist-credit":[{"name":"Linkin Park","artist":{"id":"lp","name":"Linkin Park"}}],
           "releases":[
             {"id":"c","title":"Greatest Hits","date":"2010-01-01","status":"Official","release-group":{"id":"rg-comp","primary-type":"Album","secondary-types":["Compilation"]}},
             {"id":"m","title":"Meteora","date":"2003-03-24","status":"Official","release-group":{"id":"rg-met","primary-type":"Album","secondary-types":[]}}],
           "genres":[{"name":"Nu Metal","count":8},{"name":"Alternative Rock","count":5},{"name":"pop","count":1}]},
          {"id":"r-cover","score":98,"title":"Numb","artist-credit":[{"name":"Some Cover Band","artist":{"id":"cb","name":"Some Cover Band"}}]}
        ]}"#).unwrap().recordings
    }

    fn none() -> HashMap<String, Vec<String>> {
        HashMap::new()
    }

    #[test]
    fn picks_matching_artist_and_ignores_covers() {
        let recs = fixture();
        assert_eq!(pick(&recs, "Linkin Park", "Numb", &none()).unwrap().id, "r-main");
        assert!(pick(&recs, "Outro Artista", "Numb", &none()).is_none());
    }

    #[test]
    fn short_names_do_not_match_by_substring() {
        // "MC" não pode casar com "MC Kevin" só por estar contido
        assert!(!names_match("MC", "MC Kevin"));
        assert!(names_match("Linkin Park", "linkin park"));
        assert!(names_match("Racionais MC's", "Racionais MCs"));
    }

    #[test]
    fn alternative_artist_names_confirm_the_match() {
        let recs = serde_json::from_str::<SearchResp>(r#"{"recordings":[
          {"id":"jp","score":100,"title":"Numb","artist-credit":[{"name":"リンキン・パーク","artist":{"id":"lp","name":"リンキン・パーク"}}]}
        ]}"#).unwrap().recordings;
        assert!(pick(&recs, "Linkin Park", "Numb", &none()).is_none());
        assert_eq!(alias_candidates(&recs, "Numb"), vec!["lp".to_string()]);
        let info: ArtistInfo = serde_json::from_str(r#"{"name":"Linkin Park","sort-name":"Linkin Park","aliases":[{"name":"リンキン・パーク"}],"genres":[],"tags":[]}"#).unwrap();
        let mut al = HashMap::new();
        al.insert("lp".to_string(), artist_names(&info));
        assert_eq!(pick(&recs, "Linkin Park", "Numb", &al).unwrap().id, "jp");
    }

    #[test]
    fn attributes_prefer_original_album_and_weight_genres_by_votes() {
        let recs = fixture();
        let r = pick(&recs, "Linkin Park", "Numb", &none()).unwrap();
        let at = to_attributes("v1", r, &Context::default());
        let album = at.iter().find(|a| a.kind == "album").unwrap();
        assert_eq!(album.value, "rg-met");
        assert_eq!(at.iter().find(|a| a.kind == "year").unwrap().value, "2003");
        let g: Vec<_> = at.iter().filter(|a| a.kind == "genre").collect();
        assert_eq!(g[0].value, "nu metal");
        assert!(g[0].confidence > g[1].confidence);
        assert!(g.iter().all(|x| x.value != "pop" || x.confidence < 0.6));
        assert!(at.iter().all(|a| a.source == "musicbrainz" && a.validation == "validated"));
    }

    #[test]
    fn genres_combine_recording_album_and_artist_levels() {
        let mut recs = fixture();
        recs[1].genres.clear();
        recs[1].tags = vec![Genre { name: "rap rock".into(), count: Some(3) }, Genre { name: "seen live".into(), count: Some(1) }];
        let ctx = Context {
            release_group: Some(Tagged { genres: vec![Genre { name: "alternative metal".into(), count: Some(5) }], tags: vec![] }),
            artist: Some(ArtistInfo { genres: vec![Genre { name: "nu metal".into(), count: Some(10) }, Genre { name: "alternative metal".into(), count: Some(2) }], ..Default::default() }),
        };
        let g = genre_attributes(&recs[1], &ctx);
        let find = |n: &str| g.iter().find(|x| x.0 == n).cloned();
        // gravação (tag) > álbum (gênero) > artista (gênero), cada um com sua origem registrada
        let rr = find("rap rock").unwrap();
        assert_eq!(rr.1["level"], "recording");
        assert_eq!(rr.1["tag"], true);
        let am = find("alternative metal").unwrap();
        assert_eq!(am.1["level"], "release-group"); // melhor nível vence
        let nm = find("nu metal").unwrap();
        assert_eq!(nm.1["level"], "artist");
        assert!(nm.2 < am.2);
        // tags sem significado de estilo seguem marcadas como tag (a taxonomia do app as descarta)
        assert_eq!(find("seen live").unwrap().1["tag"], true);
    }

    #[test]
    fn artist_level_only_when_nothing_else() {
        let mut recs = fixture();
        recs[1].genres.clear();
        let ctx = Context { artist: Some(ArtistInfo { genres: vec![Genre { name: "rap rock".into(), count: Some(4) }], ..Default::default() }), ..Default::default() };
        let at = to_attributes("v1", &recs[1], &ctx);
        let g = at.iter().find(|a| a.kind == "genre").unwrap();
        assert_eq!(g.value, "rap rock");
        assert!(g.confidence < 0.7);
    }

    #[test]
    fn escapes_lucene() {
        assert_eq!(lucene_escape("AC/DC: \"T\""), "AC\\/DC\\: \\\"T\\\"");
    }
}
