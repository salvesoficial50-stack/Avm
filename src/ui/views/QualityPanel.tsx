import { useState } from "react";
import type { QualityReport } from "../../music/quality";
import { CONTENT_LABEL, type ContentType } from "../../music/classify";

const SRC: Record<string, string> = {
  musicbrainz: "MusicBrainz", user: "você", youtube_autogen: "faixa oficial do YouTube", youtube_topic: "tópicos do YouTube",
  youtube_tags: "tags do autor", title_pattern: "padrão do título", library_artist: "outras faixas do artista", youtube_title: "título",
};
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

/** Qualidade real da identificação na SUA biblioteca (sem dados de exemplo). */
export function QualityPanel({ report: r }: { report: QualityReport }) {
  const [copied, setCopied] = useState(false);
  const types = (Object.entries(r.byType) as [ContentType, number][]).sort((a, b) => b[1] - a[1]);
  return (
    <div className="quality settings">
      <p className="muted small">Números calculados agora sobre as suas curtidas. A concordância usa as revisões que você fez (É música / Não é música).</p>
      <h3>Base de recomendações</h3>
      <dl className="stats">
        <dt>Curtidas disponíveis</dt><dd>{r.liked}</dd>
        <dt>Músicas na base</dt><dd>{r.library}</dd>
        <dt>Com artista identificado</dt><dd>{pct(r.withArtist, r.library)}</dd>
        <dt>Artista confirmado (MusicBrainz/oficial)</dt><dd>{pct(r.artistConfirmed, r.library)}</dd>
        <dt>Com estilo identificado</dt><dd>{pct(r.withGenre, r.library)}</dd>
        <dt>Estilo com confiança ≥ 60%</dt><dd>{pct(r.genreConfirmed, r.library)}</dd>
        <dt>Com mais de um estilo</dt><dd>{pct(r.multiGenre, r.library)}</dd>
        <dt>Sem estilo (desconhecido)</dt><dd>{r.withoutGenre}</dd>
      </dl>
      <h3>Origem do estilo principal</h3>
      <dl className="stats">
        {Object.entries(r.genreSources).sort((a, b) => b[1] - a[1]).map(([k, v]) => [<dt key={k}>{SRC[k] ?? k}</dt>, <dd key={k + "v"}>{v}</dd>])}
      </dl>
      <h3>Classificação das curtidas</h3>
      <dl className="stats">
        <dt>Música (alta confiança)</dt><dd>{r.byClass.music_high}</dd>
        <dt>Música provável</dt><dd>{r.byClass.music_probable}</dd>
        <dt>Não identificado</dt><dd>{r.byClass.unknown}</dd>
        <dt>Vídeo comum</dt><dd>{r.byClass.non_music}</dd>
        <dt>Esperando revisão</dt><dd>{r.ambiguous}</dd>
      </dl>
      <h3>Tipos de conteúdo</h3>
      <dl className="stats">{types.map(([k, v]) => [<dt key={k}>{CONTENT_LABEL[k]}</dt>, <dd key={k + "v"}>{v}</dd>])}</dl>
      <h3>Concordância com as suas revisões</h3>
      {r.reviewed ? (
        <p className="small">{r.agreement.agree} de {r.reviewed} revisões concordam com a classificação automática ({pct(r.agreement.agree, r.reviewed)}).</p>
      ) : <p className="muted small">Você ainda não revisou nenhuma curtida.</p>}
      <button className="btn small ghost" onClick={() => { void navigator.clipboard.writeText(JSON.stringify(r, null, 2)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>
        {copied ? "Copiado" : "Copiar relatório (só números)"}
      </button>
    </div>
  );
}
