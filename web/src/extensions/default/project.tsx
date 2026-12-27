export function ProjectFrame({
  title,
}: {
  source: string;
  title: string;
  height: string;
  heroInput: string;
  preview: boolean;
}) {
  return (
    <p role="status">{title} · 此构建未包含项目播放器，请使用官方发行版。</p>
  );
}
