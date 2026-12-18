//! Enriquecimento de metadados pelo MusicBrainz (base aberta e colaborativa).
//! Regras do serviço: no máximo 1 requisição por segundo e User-Agent identificando o aplicativo.
//! Só são gravados dados com evidência: gravação encontrada com pontuação alta e artista coincidente.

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
#[derive(Deserialize, Debug)]
struct ArtistResp {
    #[serde(default)]
    genres: Vec<Genre>,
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

/// Escolhe a melhor gravação: pontuação ≥ 90 e artista principal coincidente com o informado.
pub fn pick<'a>(recs: &'a [Recording], artist: &str, title: &str) -> Option<&'a Recording> {
    let na = norm(artist);
    let nt = norm(title);
    recs.iter()
        .filter(|r| r.score.unwrap_or(0) >= 90)
        .filter(|r| r.artist_credit.iter().any(|c| { let n = norm(&c.name); !n.is_empty() && (n == na || na.contains(&n) || n.contains(&na)) }))
        .filter(|r| { let t = norm(&r.title); t == nt || nt.starts_with(&t) || t.starts_with(&nt) })
        .max_by_key(|r| r.score.unwrap_or(0))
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
pub fn to_attributes(video_id: &str, r: &Recording, artist_genres: &HashMap<String, Vec<(String, i64)>>) -> Vec<AttributeRow> {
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
    // estilos: gêneros curados da gravação (votos da comunidade); se não houver, os do artista (confiança menor)
    let mut genres: Vec<(String, i64, f64)> = r.genres.iter().map(|g| (g.name.clone(), g.count.unwrap_or(1), 0.85)).collect();
    if genres.is_empty() {
        for c in r.artist_credit.iter().take(1) {
            if let Some(gs) = artist_genres.get(&c.artist.id) {
                genres.extend(gs.iter().map(|(n, k)| (n.clone(), *k, 0.65)));
            }
        }
    }
    let max = genres.iter().map(|g| g.1).max().unwrap_or(1).max(1) as f64;
    genres.sort_by(|a, b| b.1.cmp(&a.1));
    for (name, count, base) in genres.into_iter().take(6) {
        // gêneros com poucos votos relativos recebem menos confiança
        let conf = base * (0.5 + 0.5 * (count as f64 / max));
        if conf >= 0.35 {
            out.push(a("genre", name.to_lowercase(), serde_json::json!({ "votes": count }), (conf * 100.0).round() / 100.0));
        }
    }
    out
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

    pub async fn find(&self, artist: &str, title: &str) -> AppResult<Option<Recording>> {
        let query = format!("recording:\"{}\" AND artist:\"{}\"", lucene_escape(title), lucene_escape(artist));
        let r: SearchResp = self.get(&format!("{MB}/recording"), &[("query", &query), ("limit", "8")]).await?;
        let Some(best) = pick(&r.recordings, artist, title).cloned() else { return Ok(None) };
        // detalhes: gêneros curados e lançamentos completos
        let full: Recording = self.get(&format!("{MB}/recording/{}", best.id), &[("inc", "artist-credits+releases+release-groups+genres")]).await?;
        Ok(Some(Recording { score: best.score, ..full }))
    }

    pub async fn artist_genres(&self, mbid: &str) -> AppResult<Vec<(String, i64)>> {
        let r: ArtistResp = self.get(&format!("{MB}/artist/{mbid}"), &[("inc", "genres")]).await?;
        Ok(r.genres.into_iter().map(|g| (g.name, g.count.unwrap_or(1))).collect())
    }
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

    #[test]
    fn picks_matching_artist_and_ignores_covers() {
        let recs = fixture();
        assert_eq!(pick(&recs, "Linkin Park", "Numb").unwrap().id, "r-main");
        assert!(pick(&recs, "Outro Artista", "Numb").is_none());
    }

    #[test]
    fn attributes_prefer_original_album_and_weight_genres_by_votes() {
        let recs = fixture();
        let r = pick(&recs, "Linkin Park", "Numb").unwrap();
        let at = to_attributes("v1", r, &HashMap::new());
        let album = at.iter().find(|a| a.kind == "album").unwrap();
        assert_eq!(album.value, "rg-met");
        assert_eq!(at.iter().find(|a| a.kind == "year").unwrap().value, "2003");
        let g: Vec<_> = at.iter().filter(|a| a.kind == "genre").collect();
        assert_eq!(g[0].value, "nu metal");
        assert!(g[0].confidence > g[1].confidence);
        // "pop" com 1 voto de 8 cai abaixo do corte… ou fica com confiança baixa
        assert!(g.iter().all(|x| x.value != "pop" || x.confidence < 0.6));
        assert!(at.iter().all(|a| a.source == "musicbrainz" && a.validation == "validated"));
    }

    #[test]
    fn falls_back_to_artist_genres_with_lower_confidence() {
        let mut recs = fixture();
        recs[1].genres.clear();
        let mut ag = HashMap::new();
        ag.insert("lp".to_string(), vec![("rap rock".to_string(), 4i64)]);
        let at = to_attributes("v1", &recs[1], &ag);
        let g = at.iter().find(|a| a.kind == "genre").unwrap();
        assert_eq!(g.value, "rap rock");
        assert!(g.confidence < 0.7);
    }

    #[test]
    fn escapes_lucene() {
        assert_eq!(lucene_escape("AC/DC: \"T\""), "AC\\/DC\\: \\\"T\\\"");
    }
}
