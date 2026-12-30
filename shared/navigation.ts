import type { NavigationItem } from './types.ts';

export const DEFAULT_HEADER_NAV: NavigationItem[] = [
  { id: 'nav-home', label: 'Home', url: '/', location: 'HEADER', displayOrder: 1, visible: true },
  {
    id: 'nav-offerings',
    label: 'Our Offerings',
    url: '/products',
    location: 'HEADER',
    displayOrder: 2,
    visible: true,
  },
  {
    id: 'nav-products',
    label: 'Products',
    url: '/products',
    location: 'HEADER',
    parentId: 'nav-offerings',
    description: 'Explore industrial components and safety equipment.',
    displayOrder: 3,
    visible: true,
  },
  {
    id: 'nav-services',
    label: 'Our Services',
    url: '/services',
    location: 'HEADER',
    parentId: 'nav-offerings',
    description: 'Discover consultation, installation and technical support.',
    displayOrder: 4,
    visible: true,
  },
  {
    id: 'nav-quote',
    label: 'Request for Quote',
    url: '/request-quote',
    location: 'HEADER',
    displayOrder: 5,
    visible: true,
  },
  {
    id: 'nav-lets-talk',
    label: "Let's Talk",
    url: '/lets-talk',
    location: 'HEADER',
    displayOrder: 6,
    visible: true,
    isCta: true,
  },
];

export const TARGET_PAGE_OPTIONS: Array<{ label: string; url: string }> = [
  { label: 'Home', url: '/' },
  { label: 'Products Catalogue', url: '/products' },
  { label: 'Our Services', url: '/services' },
  { label: 'Request for Quote', url: '/request-quote' },
  { label: 'Quote List', url: '/quote-list' },
  { label: "Let's Talk", url: '/lets-talk' },
  { label: 'Privacy Policy', url: '/privacy-policy' },
  { label: 'Terms and Conditions', url: '/terms-and-conditions' },
];

export function isValidNavUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return true;
  try {
    const parsed = new URL(trimmed);
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

export interface NormalizedHeaderNav {
  primaryItems: Array<{ item: NavigationItem; children: NavigationItem[] }>;
  ctaItems: NavigationItem[];
}

export function normalizeHeaderNavigation(items?: NavigationItem[] | null): NormalizedHeaderNav {
  const safeList = Array.isArray(items)
    ? items.filter(
        (raw): raw is NavigationItem =>
          Boolean(raw) &&
          typeof raw === 'object' &&
          typeof raw.id === 'string' &&
          raw.id.trim().length > 0 &&
          typeof raw.label === 'string' &&
          raw.label.trim().length > 0 &&
          raw.location === 'HEADER' &&
          raw.visible === true &&
          isValidNavUrl(raw.url)
      )
    : [];

  const source = safeList.length > 0 ? safeList : DEFAULT_HEADER_NAV;
  const sorted = [...source].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

  const parentMap = new Map<string, NavigationItem>();
  for (const item of sorted) {
    if (!item.parentId) {
      parentMap.set(item.id, item);
    }
  }

  const childrenByParent = new Map<string, NavigationItem[]>();
  const orphanVirtualOfferings: NavigationItem[] = [];
  const topLevel: NavigationItem[] = [];
  const ctaItems: NavigationItem[] = [];

  for (const item of sorted) {
    if (item.isCta) {
      ctaItems.push(item);
      continue;
    }
    if (item.parentId && parentMap.has(item.parentId)) {
      const list = childrenByParent.get(item.parentId) || [];
      list.push(item);
      childrenByParent.set(item.parentId, list);
    } else if (item.parentId === 'offerings') {
      orphanVirtualOfferings.push(item);
    } else {
      topLevel.push(item);
    }
  }

  const primaryItems: Array<{ item: NavigationItem; children: NavigationItem[] }> = [];
  let insertedVirtual = false;

  for (const item of topLevel) {
    primaryItems.push({ item, children: childrenByParent.get(item.id) || [] });
    if (!insertedVirtual && orphanVirtualOfferings.length > 0 && item.url === '/') {
      primaryItems.push({
        item: {
          id: 'virtual-offerings',
          label: 'Our Offerings',
          url: orphanVirtualOfferings[0].url || '/products',
          location: 'HEADER',
          displayOrder: item.displayOrder + 0.5,
          visible: true,
        },
        children: orphanVirtualOfferings,
      });
      insertedVirtual = true;
    }
  }

  if (!insertedVirtual && orphanVirtualOfferings.length > 0) {
    primaryItems.push({
      item: {
        id: 'virtual-offerings',
        label: 'Our Offerings',
        url: orphanVirtualOfferings[0].url || '/products',
        location: 'HEADER',
        displayOrder: 99,
        visible: true,
      },
      children: orphanVirtualOfferings,
    });
  }

  return { primaryItems, ctaItems };
}

export function normalizeLocationOrders(
  items: NavigationItem[],
  location: NavigationItem['location']
): NavigationItem[] {
  let order = 1;
  return items.map((item) => {
    if (item.location !== location) return item;
    return { ...item, displayOrder: order++ };
  });
}

export function addNavItem(items: NavigationItem[], next: Omit<NavigationItem, 'displayOrder'>): NavigationItem[] {
  const existingInLoc = items.filter((i) => i.location === next.location);
  const created: NavigationItem = {
    ...next,
    label: next.label.trim(),
    url: next.url.trim(),
    displayOrder: existingInLoc.length + 1,
  };
  return normalizeLocationOrders([...items, created], next.location);
}

export function updateNavItem(
  items: NavigationItem[],
  id: string,
  patch: Partial<NavigationItem>
): NavigationItem[] {
  const prev = items.find((i) => i.id === id);
  if (!prev) return items;
  const updated = items.map((item) => (item.id === id ? { ...item, ...patch, id: item.id } : item));
  let result = normalizeLocationOrders(updated, prev.location);
  if (patch.location && patch.location !== prev.location) {
    result = normalizeLocationOrders(result, patch.location);
  }
  return result;
}

export function removeNavItem(items: NavigationItem[], id: string): NavigationItem[] {
  const target = items.find((i) => i.id === id);
  if (!target) return items;
  const remaining = items
    .filter((item) => item.id !== id)
    .map((item) => (item.parentId === id ? { ...item, parentId: undefined } : item));
  return normalizeLocationOrders(remaining, target.location);
}

export function moveNavItem(
  items: NavigationItem[],
  id: string,
  direction: 'up' | 'down'
): NavigationItem[] {
  const target = items.find((i) => i.id === id);
  if (!target) return items;

  const locItems = items
    .filter((i) => i.location === target.location)
    .sort((a, b) => a.displayOrder - b.displayOrder);
  const others = items.filter((i) => i.location !== target.location);

  const idx = locItems.findIndex((i) => i.id === id);
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (idx < 0 || swapIdx < 0 || swapIdx >= locItems.length) {
    return items;
  }

  const reordered = [...locItems];
  const [moved] = reordered.splice(idx, 1);
  reordered.splice(swapIdx, 0, moved);

  const reindexed = reordered.map((item, i) => ({ ...item, displayOrder: i + 1 }));
  return [...others, ...reindexed];
}
