export function githubFileUrl(commit, file) {
  try {
    const url = new URL(commit.githubUrl);
    const match = url.pathname.match(/^\/([^/]+)\/([^/]+)\/commit\/([0-9a-f]+)\/?$/i);
    const parts = file.split('/');
    if (
      url.origin !== 'https://github.com' ||
      !match ||
      parts.some((part) => !part || part === '.' || part === '..')
    )
      return null;
    return `https://github.com/${match[1]}/${match[2]}/blob/${match[3]}/${parts.map(encodeURIComponent).join('/')}`;
  } catch {
    return null;
  }
}
