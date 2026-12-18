//! Cliente da YouTube Data API v3 (somente leitura) com controle de cota local.
//! Custos (unidades): channels.list 1, playlistItems.list 1, videos.list 1, search.list 100.

use crate::db::repo::LikedVideo;
use crate::error::AppError;
use serde::{Deserialize, Serialize};

const API: &str = "https://www.googleapis.com/youtube/v3";

#[derive(Deserialize)]
struct Page<T> {
    items: Vec<T>,
    #[serde(rename = "nextPageToken")]
    next_page_token: Option<String>,
}

#[derive(Deserialize)]
struct ChannelItem {
    #[serde(rename = "contentDetails")]
    content_details: ChannelContent,
}
#[derive(Deserialize)]
struct ChannelContent {
    #[serde(rename = "relatedPlaylists")]
    related: Related,
}
#[derive(Deserialize)]
struct Related {
    likes: Option<String>,
}

#[derive(Deserialize, Debug)]
pub struct PlaylistItem {
    snippet: PlSnippet,
    #[serde(rename = "contentDetails")]
    content_details: PlContent,
}
#[derive(Deserialize, Debug)]
struct PlSnippet {
    title: String,
    #[serde(rename = "publishedAt")]
    published_at: Option<String>, // momento em que o item entrou na playlist (= momento do like)
}
#[derive(Deserialize, Debug)]
struct PlContent {
    #[serde(rename = "videoId")]
    video_id: String,
}

#[derive(Deserialize, Debug, Clone)]
pub struct Video {
    pub id: String,
    snippet: VSnippet,
    #[serde(rename = "contentDetails")]
    content_details: Option<VContent>,
    #[serde(rename = "topicDetails")]
    topic_details: Option<VTopics>,
    status: Option<VStatus>,
}
#[derive(Deserialize, Debug, Clone)]
struct VSnippet {
    title: String,
    description: Option<String>,
    #[serde(rename = "channelId")]
    channel_id: Option<String>,
    #[serde(rename = "channelTitle")]
    channel_title: Option<String>,
    #[serde(rename = "categoryId")]
    category_id: Option<String>,
    #[serde(rename = "publishedAt")]
    published_at: Option<String>,
    tags: Option<Vec<String>>,
    thumbnails: Option<Thumbs>,
}
#[derive(Deserialize, Debug, Clone)]
struct Thumbs {
    medium: Option<Thumb>,
    high: Option<Thumb>,
    default: Option<Thumb>,
}
#[derive(Deserialize, Debug, Clone)]
struct Thumb {
    url: String,
}
#[derive(Deserialize, Debug, Clone)]
struct VContent {
    duration: Option<String>,
}
#[derive(Deserialize, Debug, Clone)]
struct VTopics {
    #[serde(rename = "topicCategories")]
    topic_categories: Option<Vec<String>>,
}
#[derive(Deserialize, Debug, Clone)]
struct VStatus {
    embeddable: Option<bool>,
}

/// ISO 8601 (PT#H#M#S) → segundos.
pub fn parse_duration(s: &str) -> Option<i64> {
    let s = s.strip_prefix('P')?;
    let (days, t) = match s.split_once('T') { Some((d, t)) => (d, t), None => (s, "") };
    let mut total = 0i64;
    let mut num = String::new();
    for c in days.chars() {
        if c.is_ascii_digit() { num.push(c) } else if c == 'D' { total += num.parse::<i64>().ok()? * 86400; num.clear() } else { return None }
    }
    for c in t.chars() {
        if c.is_ascii_digit() { num.push(c); continue }
        let n: i64 = num.parse().ok()?;
        num.clear();
        total += match c { 'H' => n * 3600, 'M' => n * 60, 'S' => n, _ => return None };
    }
    Some(total)
}

/// Junta item da playlist + recurso de vídeo. Vídeo ausente em videos.list = privado/removido.
pub fn merge(item: &PlaylistItem, video: Option<&Video>) -> LikedVideo {
    match video {
        Some(v) => LikedVideo {
            video_id: v.id.clone(),
            title: v.snippet.title.clone(),
            channel_id: v.snippet.channel_id.clone(),
            channel_title: v.snippet.channel_title.clone(),
            description: v.snippet.description.clone(),
            category_id: v.snippet.category_id.clone(),
            topic_categories: v.topic_details.as_ref().and_then(|t| t.topic_categories.clone()).unwrap_or_default(),
            tags: v.snippet.tags.clone().unwrap_or_default(),
            duration_sec: v.content_details.as_ref().and_then(|c| c.duration.as_deref()).and_then(parse_duration),
            thumbnail_url: v.snippet.thumbnails.as_ref().and_then(|t| t.medium.as_ref().or(t.high.as_ref()).or(t.default.as_ref())).map(|t| t.url.clone()),
            published_at: v.snippet.published_at.clone(),
            liked_at: item.snippet.published_at.clone(),
            embeddable: v.status.as_ref().and_then(|s| s.embeddable),
            available: true,
        },
        None => LikedVideo {
            video_id: item.content_details.video_id.clone(),
            title: item.snippet.title.clone(),
            liked_at: item.snippet.published_at.clone(),
            available: false,
            ..Default::default()
        },
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub video_id: String,
    pub title: String,
    pub channel_title: String,
    pub thumbnail_url: Option<String>,
    pub published_at: Option<String>,
}

pub struct YouTube {
    http: reqwest::Client,
}

pub enum ApiError {
    Unauthorized,
    Quota,
    Other(String),
}

impl From<ApiError> for AppError {
    fn from(e: ApiError) -> Self {
        match e {
            ApiError::Unauthorized => AppError::InvalidGrant,
            ApiError::Quota => AppError::Msg("Cota diária da YouTube Data API esgotada. Ela renova à meia-noite do horário do Pacífico.".into()),
            ApiError::Other(s) => AppError::Msg(s),
        }
    }
}

impl YouTube {
    pub fn new(http: reqwest::Client) -> Self {
        Self { http }
    }

    async fn get<T: for<'de> Deserialize<'de>>(&self, token: &str, path: &str, q: &[(&str, &str)]) -> Result<T, ApiError> {
        let mut attempt = 0;
        loop {
            let resp = self.http.get(format!("{API}/{path}")).bearer_auth(token).query(q).send().await.map_err(|e| ApiError::Other(format!("Falha de rede: {}", e.without_url())))?;
            let st = resp.status();
            if st.is_success() {
                return resp.json::<T>().await.map_err(|e| ApiError::Other(format!("Resposta inesperada da API: {e}")));
            }
            let body = resp.text().await.unwrap_or_default();
            if st.as_u16() == 401 {
                return Err(ApiError::Unauthorized);
            }
            if st.as_u16() == 403 && (body.contains("quotaExceeded") || body.contains("dailyLimitExceeded")) {
                return Err(ApiError::Quota);
            }
            if (st.is_server_error() || st.as_u16() == 429) && attempt < 3 {
                attempt += 1;
                tokio::time::sleep(std::time::Duration::from_millis(500 * 2u64.pow(attempt))).await;
                continue;
            }
            let reason = serde_json::from_str::<serde_json::Value>(&body).ok().and_then(|v| v["error"]["message"].as_str().map(String::from)).unwrap_or_else(|| st.to_string());
            return Err(ApiError::Other(format!("YouTube API: {reason}")));
        }
    }

    pub async fn likes_playlist_id(&self, token: &str) -> Result<String, ApiError> {
        let p: Page<ChannelItem> = self.get(token, "channels", &[("part", "contentDetails"), ("mine", "true")]).await?;
        p.items.into_iter().next().and_then(|c| c.content_details.related.likes).ok_or_else(|| ApiError::Other("Esta conta não tem canal do YouTube; a lista de curtidas não está disponível pela API.".into()))
    }

    /// Lê a playlist de curtidas inteira (1 unidade por página de 50).
    pub async fn liked_items(&self, token: &str, playlist: &str, mut progress: impl FnMut(usize)) -> Result<(Vec<PlaylistItem>, u32), ApiError> {
        let mut out = Vec::new();
        let mut page_token: Option<String> = None;
        let mut cost = 0;
        loop {
            let mut q = vec![("part", "snippet,contentDetails"), ("playlistId", playlist), ("maxResults", "50")];
            if let Some(t) = page_token.as_deref() {
                q.push(("pageToken", t));
            }
            let p: Page<PlaylistItem> = self.get(token, "playlistItems", &q).await?;
            cost += 1;
            out.extend(p.items);
            progress(out.len());
            match p.next_page_token {
                Some(t) => page_token = Some(t),
                None => break,
            }
        }
        Ok((out, cost))
    }

    pub async fn videos(&self, token: &str, ids: &[String]) -> Result<(Vec<Video>, u32), ApiError> {
        let mut out = Vec::new();
        let mut cost = 0;
        for chunk in ids.chunks(50) {
            let joined = chunk.join(",");
            let p: Page<Video> = self.get(token, "videos", &[("part", "snippet,contentDetails,topicDetails,status"), ("id", &joined), ("maxResults", "50")]).await?;
            cost += 1;
            out.extend(p.items);
        }
        Ok((out, cost))
    }

    pub async fn search(&self, token: &str, query: &str, music_only: bool) -> Result<Vec<SearchResult>, ApiError> {
        #[derive(Deserialize)]
        struct Item { id: Id, snippet: Snip }
        #[derive(Deserialize)]
        struct Id { #[serde(rename = "videoId")] video_id: Option<String> }
        #[derive(Deserialize)]
        struct Snip { title: String, #[serde(rename = "channelTitle")] channel_title: String, #[serde(rename = "publishedAt")] published_at: Option<String>, thumbnails: Option<Thumbs> }
        let mut q = vec![("part", "snippet"), ("type", "video"), ("q", query), ("maxResults", "25"), ("videoEmbeddable", "true"), ("safeSearch", "none")];
        if music_only {
            q.push(("videoCategoryId", "10"));
        }
        let p: Page<Item> = self.get(token, "search", &q).await?;
        Ok(p.items.into_iter().filter_map(|i| {
            Some(SearchResult {
                video_id: i.id.video_id?,
                title: decode_entities(&i.snippet.title),
                channel_title: decode_entities(&i.snippet.channel_title),
                thumbnail_url: i.snippet.thumbnails.and_then(|t| t.medium.or(t.high).or(t.default)).map(|t| t.url),
                published_at: i.snippet.published_at,
            })
        }).collect())
    }
}

/// search.list devolve títulos com entidades HTML (&amp; &#39; …).
pub fn decode_entities(s: &str) -> String {
    s.replace("&amp;", "&").replace("&#39;", "'").replace("&quot;", "\"").replace("&lt;", "<").replace("&gt;", ">")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn durations() {
        assert_eq!(parse_duration("PT3M33S"), Some(213));
        assert_eq!(parse_duration("PT1H2M"), Some(3720));
        assert_eq!(parse_duration("PT45S"), Some(45));
        assert_eq!(parse_duration("P1DT1S"), Some(86401));
        assert_eq!(parse_duration("P0D"), Some(0));
        assert_eq!(parse_duration("bogus"), None);
    }

    #[test]
    fn merges_api_payloads_and_marks_unavailable() {
        let items: Page<PlaylistItem> = serde_json::from_str(r#"{"items":[
          {"snippet":{"title":"In the End","publishedAt":"2024-05-01T10:00:00Z"},"contentDetails":{"videoId":"abc"},"status":{"privacyStatus":"public"}},
          {"snippet":{"title":"Private video","publishedAt":"2023-01-01T00:00:00Z"},"contentDetails":{"videoId":"gone"},"status":{"privacyStatus":"private"}}
        ]}"#).unwrap();
        let vids: Page<Video> = serde_json::from_str(r#"{"items":[
          {"id":"abc","snippet":{"title":"In the End","description":"Provided to YouTube by Warner","channelId":"UC1","channelTitle":"Linkin Park - Topic","categoryId":"10","publishedAt":"2018-01-01T00:00:00Z","tags":["linkin park"],"thumbnails":{"medium":{"url":"https://i.ytimg.com/vi/abc/mqdefault.jpg"}}},
           "contentDetails":{"duration":"PT3M36S"},"topicDetails":{"topicCategories":["https://en.wikipedia.org/wiki/Rock_music"]},"status":{"embeddable":true}}
        ]}"#).unwrap();
        let a = merge(&items.items[0], vids.items.iter().find(|v| v.id == "abc"));
        assert!(a.available);
        assert_eq!(a.duration_sec, Some(216));
        assert_eq!(a.channel_title.as_deref(), Some("Linkin Park - Topic"));
        assert_eq!(a.liked_at.as_deref(), Some("2024-05-01T10:00:00Z"));
        assert_eq!(a.topic_categories, vec!["https://en.wikipedia.org/wiki/Rock_music"]);
        let b = merge(&items.items[1], None);
        assert!(!b.available);
        assert_eq!(b.video_id, "gone");
    }

    #[test]
    fn entities() {
        assert_eq!(decode_entities("Guns N&#39; Roses &amp; Friends"), "Guns N' Roses & Friends");
    }
}

pub fn item_video_id(i: &PlaylistItem) -> &str {
    &i.content_details.video_id
}

/// Metadados de um vídeo avulso (sem informação de like).
pub fn video_to_meta(v: &Video) -> LikedVideo {
    let dummy = PlaylistItem {
        snippet: PlSnippet { title: v.snippet.title.clone(), published_at: None },
        content_details: PlContent { video_id: v.id.clone() },
    };
    merge(&dummy, Some(v))
}
