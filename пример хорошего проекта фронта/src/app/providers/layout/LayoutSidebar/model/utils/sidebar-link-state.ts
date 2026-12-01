const normalizePath = (path: string): string => {
  if (path === '/') {
    return '/';
  }

  const trimmed = path.replace(/^\/+|\/+$/g, '');
  return `/${trimmed}`;
};

export const isSidebarItemActive = (pathname: string, itemUrl: string): boolean => {
  const normalizedPathname = normalizePath(pathname);
  const normalizedItemUrl = normalizePath(itemUrl);

  if (normalizedItemUrl === '/' || normalizedItemUrl === '/admin') {
    return normalizedPathname === normalizedItemUrl;
  }

  return normalizedPathname === normalizedItemUrl || normalizedPathname.startsWith(`${normalizedItemUrl}/`);
};
