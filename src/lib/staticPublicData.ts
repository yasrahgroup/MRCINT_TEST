import type { Product, PublicBootstrapPayload } from '../../shared/types.ts';
import rawFallback from './publicFallbackData.json';

export type EnrichedPublicProduct = Product & {
  categoryName: string;
  categorySlug: string;
};

interface PublicFallbackBundle {
  bootstrap: PublicBootstrapPayload;
  products: EnrichedPublicProduct[];
}

const bundle = rawFallback as unknown as PublicFallbackBundle;

export function getStaticBootstrapPayload(): PublicBootstrapPayload {
  return bundle.bootstrap;
}

export function getStaticProducts(options: {
  q?: string;
  category?: string;
  sort?: string;
  featured?: boolean;
} = {}): { products: EnrichedPublicProduct[]; total: number } {
  const search = String(options.q || '').trim().toLowerCase();
  const categorySlug = String(options.category || '').trim().toLowerCase();
  const sort = String(options.sort || 'order');
  const catOrderById = new Map(
    bundle.bootstrap.categories.map((c) => [c.id, c.displayOrder])
  );

  let list = [...bundle.products];

  if (categorySlug && categorySlug !== 'all') {
    list = list.filter((p) => p.categorySlug.toLowerCase() === categorySlug);
  }

  if (options.featured) {
    list = list.filter((p) => p.featured);
  }

  if (search) {
    list = list.filter((p) => {
      const haystack = [
        p.name,
        p.shortName || '',
        ...(p.acronyms || []),
        p.manufacturer || '',
        p.modelNumber || '',
        p.sku || '',
        p.shortDescription,
        p.categoryName,
        ...p.variants.flatMap((v) => [v.label, v.modelNumber || '', v.sku || '']),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(search);
    });
  }

  if (sort === 'name_asc') {
    list.sort((a, b) => a.name.localeCompare(b.name));
  } else if (sort === 'name_desc') {
    list.sort((a, b) => b.name.localeCompare(a.name));
  } else {
    list.sort((a, b) => {
      const ca = catOrderById.get(a.categoryId) ?? 99;
      const cb = catOrderById.get(b.categoryId) ?? 99;
      if (ca !== cb) return ca - cb;
      return a.displayOrder - b.displayOrder;
    });
  }

  return { products: list, total: list.length };
}

export function getStaticProductBySlug(slug: string): {
  product: EnrichedPublicProduct;
  relatedProducts: EnrichedPublicProduct[];
} | null {
  const product = bundle.products.find((p) => p.slug === slug);
  if (!product) return null;
  const relatedProducts = bundle.products
    .filter((p) => product.relatedProductIds.includes(p.id) && p.id !== product.id)
    .slice(0, 4);
  return { product, relatedProducts };
}
