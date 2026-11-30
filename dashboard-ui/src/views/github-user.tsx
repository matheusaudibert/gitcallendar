/** A GitHub username with its avatar, linking to the profile in a new tab. */
export function GithubUser({ login, size = 20 }: { login: string; size?: number }) {
  const handle = encodeURIComponent(login);
  return (
    <a
      href={`https://github.com/${handle}`}
      target="_blank"
      rel="noopener noreferrer"
      title={`Abrir @${login} no GitHub`}
      className="inline-flex min-w-0 max-w-full items-center gap-2 text-foreground hover:underline"
    >
      <img
        src={`https://github.com/${handle}.png?size=${size * 2}`}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        className="shrink-0 bg-muted"
      />
      <span className="whitespace-nowrap">@{login}</span>
    </a>
  );
}
