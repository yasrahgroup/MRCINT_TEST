import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useApp } from '../lib/appContext.tsx';
import { resolveSeoSettings, resolveWebsiteSettings } from '../../shared/defaults.ts';

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.content = content;
}

function upsertLink(rel: string, href: string) {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.rel = rel;
    document.head.appendChild(el);
  }
  el.href = href;
}

export const SeoManager: React.FC = () => {
  const { bootstrap } = useApp();
  const { pathname } = useLocation();

  useEffect(() => {
    const settings = resolveWebsiteSettings(bootstrap?.settings);
    const seo = resolveSeoSettings(settings.seo);
    const page = bootstrap?.pages[pathname] || bootstrap?.pages[pathname.replace(/^\//, '')];
    const title = page?.seoTitle || settings.defaultSeoTitle || seo.defaultOgTitle || seo.siteName;
    const description = page?.seoDescription || settings.defaultSeoDescription || seo.defaultOgDescription;
    const baseUrl = (settings.canonicalBaseUrl || '').replace(/\/$/, '');
    const canonical = baseUrl ? `${baseUrl}${pathname === '/' ? '' : pathname}` : '';

    document.title = title;
    upsertMeta('name', 'description', description);
    upsertMeta('property', 'og:site_name', seo.siteName);
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:type', 'website');
    if (seo.defaultOgImage) upsertMeta('property', 'og:image', seo.defaultOgImage);
    if (seo.twitterHandle) upsertMeta('name', 'twitter:site', `@${seo.twitterHandle}`);
    upsertMeta('name', 'twitter:card', seo.twitterCard);
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', description);
    if (seo.defaultOgImage) upsertMeta('name', 'twitter:image', seo.defaultOgImage);
    upsertMeta('name', 'robots', seo.searchIndexingEnabled ? 'index,follow' : 'noindex,nofollow');
    if (canonical) upsertLink('canonical', canonical);
    if (seo.faviconUrl) {
      upsertLink('icon', seo.faviconUrl);
      upsertLink('apple-touch-icon', seo.faviconUrl);
    }
  }, [bootstrap, pathname]);

  return null;
};
