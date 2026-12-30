import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Plus, Save, Trash2, X } from 'lucide-react';
import type {
  Product,
  ProductCategory,
  ProductDocument,
  ProductSpecification,
  ProductVariant,
  PublicationStatus,
} from '../../../shared/types.ts';
import { apiRequest } from '../../lib/api.ts';

interface CatalogueProps {
  mode: 'categories' | 'products';
  token: string;
  canEdit: boolean;
  onNotify: (msg: string) => void;
  onPublicChanged: () => void;
}

type AdminProduct = Product & { categoryName?: string };
type AdminCategory = ProductCategory & { productCount?: number };

export const CatalogueManager: React.FC<CatalogueProps> = ({
  mode,
  token,
  canEdit,
  onNotify,
  onPublicChanged,
}) => {
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editingCategory, setEditingCategory] = useState<Partial<AdminCategory> | null>(null);
  const [editingProduct, setEditingProduct] = useState<Partial<AdminProduct> | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [catsRes, prodsRes] = await Promise.all([
        apiRequest<{ categories: AdminCategory[] }>('/api/admin/categories', { token }),
        apiRequest<{ products: AdminProduct[] }>('/api/admin/products', { token }),
      ]);
      setCategories(catsRes.categories);
      setProducts(prodsRes.products);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load catalogue.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: editingCategory.name || '',
        slug: editingCategory.slug || '',
        shortDescription: editingCategory.shortDescription || '',
        imageUrl: editingCategory.imageUrl || '',
        displayOrder: Number(editingCategory.displayOrder ?? 1),
        status: (editingCategory.status || 'PUBLISHED') as PublicationStatus,
        seoTitle: editingCategory.seoTitle || '',
        seoDescription: editingCategory.seoDescription || '',
      };
      if (editingCategory.id) {
        await apiRequest(`/api/admin/categories/${editingCategory.id}`, {
          method: 'PUT',
          token,
          body: payload,
        });
        onNotify('Category updated.');
      } else {
        await apiRequest('/api/admin/categories', { method: 'POST', token, body: payload });
        onNotify('Category created.');
      }
      setEditingCategory(null);
      await loadData();
      onPublicChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save category.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCategory = async (cat: AdminCategory) => {
    try {
      await apiRequest(`/api/admin/categories/${cat.id}`, { method: 'DELETE', token });
      onNotify(`Removed category "${cat.name}".`);
      await loadData();
      onPublicChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot delete category.');
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: editingProduct.name || '',
        slug: editingProduct.slug || '',
        categoryId: editingProduct.categoryId || categories[0]?.id || '',
        shortName: editingProduct.shortName || '',
        acronyms: editingProduct.acronyms || [],
        manufacturer: editingProduct.manufacturer || '',
        modelNumber: editingProduct.modelNumber || '',
        sku: editingProduct.sku || '',
        shortDescription: editingProduct.shortDescription || '',
        description: editingProduct.description || '',
        applications: editingProduct.applications || [],
        imageUrl: editingProduct.imageUrl || '',
        gallery: editingProduct.gallery || (editingProduct.imageUrl ? [editingProduct.imageUrl] : []),
        variants: editingProduct.variants || [],
        specifications: editingProduct.specifications || [],
        documents: editingProduct.documents || [],
        relatedProductIds: editingProduct.relatedProductIds || [],
        featured: Boolean(editingProduct.featured),
        displayOrder: Number(editingProduct.displayOrder ?? 1),
        status: (editingProduct.status || 'PUBLISHED') as PublicationStatus,
        seoTitle: editingProduct.seoTitle || '',
        seoDescription: editingProduct.seoDescription || '',
      };

      if (editingProduct.id) {
        await apiRequest(`/api/admin/products/${editingProduct.id}`, {
          method: 'PUT',
          token,
          body: payload,
        });
        onNotify('Product updated.');
      } else {
        await apiRequest('/api/admin/products', { method: 'POST', token, body: payload });
        onNotify('Product created.');
      }
      setEditingProduct(null);
      await loadData();
      onPublicChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (prod: AdminProduct) => {
    try {
      await apiRequest(`/api/admin/products/${prod.id}/duplicate`, { method: 'POST', token });
      onNotify(`Duplicated "${prod.name}" as draft.`);
      await loadData();
      onPublicChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to duplicate product.');
    }
  };

  const [pendingDeleteProductId, setPendingDeleteProductId] = useState<string | null>(null);
  const handleDeleteProduct = async (prod: AdminProduct) => {
    setError(null);
    try {
      await apiRequest(`/api/admin/products/${prod.id}`, { method: 'DELETE', token });
      setPendingDeleteProductId(null);
      onNotify(`Deleted product "${prod.name}".`);
      await loadData();
      onPublicChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete product.');
    }
  };

  const filteredProducts = products.filter((p) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return [p.name, p.categoryName || '', p.sku || '', p.modelNumber || '', ...(p.acronyms || [])]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  if (mode === 'categories') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">Categories</h1>
            <p className="text-sm text-[var(--color-text-secondary)] mt-1">Manage product categories shown in navigation and catalogue filters.</p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() =>
                setEditingCategory({
                  name: '',
                  shortDescription: '',
                  imageUrl: '',
                  displayOrder: categories.length + 1,
                  status: 'PUBLISHED',
                })
              }
              className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Add Category</span>
            </button>
          )}
        </div>

        {error && <div className="p-3.5 rounded-lg bg-[#FBF1F0] border border-[#C93E3C] text-[#8F2826] text-sm">{error}</div>}

        {loading ? (
          <div className="h-40 rounded-lg bg-[var(--color-surface-alt)] animate-pulse" />
        ) : (
          <div className="overflow-x-auto bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[10px]">
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead>
                <tr className="bg-[var(--color-surface-alt)] text-xs uppercase tracking-wider text-[var(--color-text-secondary)]">
                  <th className="py-3 px-4 font-semibold">Order</th>
                  <th className="py-3 px-4 font-semibold">Category</th>
                  <th className="py-3 px-4 font-semibold">Slug</th>
                  <th className="py-3 px-4 font-semibold">Products</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  {canEdit && <th className="py-3 px-4 font-semibold text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {categories.map((cat) => (
                  <tr key={cat.id} className="border-t border-[var(--color-border)] text-sm">
                    <td className="py-3 px-4 tabular-nums">{cat.displayOrder}</td>
                    <td className="py-3 px-4 font-semibold text-[var(--color-ink)]">{cat.name}</td>
                    <td className="py-3 px-4 text-[var(--color-text-secondary)]">{cat.slug}</td>
                    <td className="py-3 px-4 tabular-nums">{cat.productCount ?? 0}</td>
                    <td className="py-3 px-4">{cat.status}</td>
                    {canEdit && (
                      <td className="py-3 px-4 text-right space-x-3">
                        <button
                          type="button"
                          onClick={() => setEditingCategory({ ...cat })}
                          className="text-sm font-semibold text-[var(--color-ink)] hover:text-[var(--color-navy)] cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(cat)}
                          className="text-sm text-[var(--color-text-muted)] hover:text-[#B42318] cursor-pointer"
                        >
                          Delete
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {editingCategory && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#182230]/40">
            <form
              onSubmit={handleSaveCategory}
              className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[var(--color-bg)] rounded-[12px] border border-[var(--color-gold)] p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl text-[var(--color-ink)]">
                  {editingCategory.id ? 'Edit Category' : 'New Category'}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingCategory(null)}
                  className="w-9 h-9 rounded-lg inline-flex items-center justify-center hover:bg-[var(--color-surface-alt)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Name *</label>
                <input
                  required
                  className="mrc-input"
                  value={editingCategory.name || ''}
                  onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Display Order</label>
                  <input
                    type="number"
                    className="mrc-input"
                    value={editingCategory.displayOrder ?? 1}
                    onChange={(e) =>
                      setEditingCategory({ ...editingCategory, displayOrder: Number(e.target.value) })
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Status</label>
                  <select
                    className="mrc-input"
                    value={editingCategory.status || 'PUBLISHED'}
                    onChange={(e) =>
                      setEditingCategory({ ...editingCategory, status: e.target.value as PublicationStatus })
                    }
                  >
                    <option value="PUBLISHED">Published</option>
                    <option value="DRAFT">Draft</option>
                    <option value="ARCHIVED">Archived</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Short Description</label>
                <textarea
                  rows={3}
                  className="mrc-input"
                  value={editingCategory.shortDescription || ''}
                  onChange={(e) => setEditingCategory({ ...editingCategory, shortDescription: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Image URL</label>
                <input
                  className="mrc-input"
                  value={editingCategory.imageUrl || ''}
                  onChange={(e) => setEditingCategory({ ...editingCategory, imageUrl: e.target.value })}
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setEditingCategory(null)} className="btn-secondary !min-h-[42px]">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary !min-h-[42px]">
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : 'Save'}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // PRODUCTS MANAGEMENT
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">Products</h1>
          <p className="text-sm text-[var(--color-text-secondary)] mt-1 tabular-nums">
            {products.length} total records across {categories.length} categories.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products..."
            className="mrc-input !w-56 !min-h-[42px] !py-1.5 text-sm"
          />
          {canEdit && (
            <button
              type="button"
              onClick={() =>
                setEditingProduct({
                  name: '',
                  categoryId: categories[0]?.id || '',
                  shortDescription: '',
                  description: '',
                  acronyms: [],
                  applications: [],
                  imageUrl: '',
                  gallery: [],
                  variants: [],
                  specifications: [],
                  documents: [],
                  relatedProductIds: [],
                  featured: false,
                  displayOrder: products.length + 1,
                  status: 'DRAFT',
                })
              }
              className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Add Product</span>
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3.5 rounded-lg bg-[#FBF1F0] border border-[#C93E3C] text-[#8F2826] text-sm">{error}</div>}

      {loading ? (
        <div className="h-56 rounded-lg bg-[var(--color-surface-alt)] animate-pulse" />
      ) : (
        <div className="overflow-x-auto bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[10px]">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="bg-[var(--color-surface-alt)] text-xs uppercase tracking-wider text-[var(--color-text-secondary)]">
                <th className="py-3 px-4 font-semibold">Product</th>
                <th className="py-3 px-4 font-semibold">Category</th>
                <th className="py-3 px-4 font-semibold">Specs / Models</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                {canEdit && <th className="py-3 px-4 font-semibold text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map((p) => (
                <tr key={p.id} className="border-t border-[var(--color-border)] text-sm hover:bg-[var(--color-bg)]">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-[var(--color-ink)]">{p.name}</p>
                    <p className="text-xs text-[var(--color-text-muted)]">{p.slug}</p>
                  </td>
                  <td className="py-3 px-4 text-[var(--color-text-secondary)]">{p.categoryName}</td>
                  <td className="py-3 px-4 text-[var(--color-text-secondary)] tabular-nums">
                    {p.specifications.length} specs · {p.variants.length} models · {p.documents.length} docs
                  </td>
                  <td className="py-3 px-4 font-medium text-[var(--color-ink)]">{p.status}</td>
                  {canEdit && (
                    <td className="py-3 px-4 text-right space-x-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setEditingProduct(structuredClone(p))}
                        className="font-semibold text-[var(--color-ink)] hover:text-[var(--color-navy)] cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(p)}
                        title="Duplicate as draft"
                        className="inline-flex items-center gap-1 text-[var(--color-text-secondary)] hover:text-[var(--color-ink)] cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Duplicate</span>
                      </button>
                      {pendingDeleteProductId === p.id ? (
                        <span className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(p)}
                            className="text-xs font-semibold text-[#C93E3C] hover:underline cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteProductId(null)}
                            className="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-ink)] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteProductId(p.id)}
                          title="Delete product"
                          aria-label={`Delete ${p.name}`}
                          className="inline-flex items-center text-[var(--color-text-muted)] hover:text-[#C93E3C] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Product Editor Modal */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#182230]/45">
          <form
            onSubmit={handleSaveProduct}
            className="w-full max-w-3xl max-h-[92vh] overflow-y-auto bg-[var(--color-bg)] rounded-[12px] border border-[var(--color-gold)] p-6 sm:p-7 space-y-5"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--color-border)]">
              <h2 className="font-display text-2xl text-[var(--color-ink)]">
                {editingProduct.id ? `Edit ${editingProduct.name}` : 'Create Product'}
              </h2>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="w-9 h-9 rounded-lg inline-flex items-center justify-center hover:bg-[var(--color-surface-alt)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Product Name *</label>
                <input
                  required
                  className="mrc-input"
                  value={editingProduct.name || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Category *</label>
                <select
                  className="mrc-input"
                  value={editingProduct.categoryId || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, categoryId: e.target.value })}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Status</label>
                <select
                  className="mrc-input"
                  value={editingProduct.status || 'DRAFT'}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, status: e.target.value as PublicationStatus })
                  }
                >
                  <option value="PUBLISHED">Published</option>
                  <option value="DRAFT">Draft</option>
                  <option value="ARCHIVED">Archived</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Manufacturer (optional)</label>
                <input
                  className="mrc-input"
                  value={editingProduct.manufacturer || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, manufacturer: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Model Number (optional)</label>
                <input
                  className="mrc-input"
                  value={editingProduct.modelNumber || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, modelNumber: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">SKU (optional)</label>
                <input
                  className="mrc-input"
                  value={editingProduct.sku || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, sku: e.target.value })}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Primary Image URL</label>
              <input
                className="mrc-input"
                value={editingProduct.imageUrl || ''}
                onChange={(e) => setEditingProduct({ ...editingProduct, imageUrl: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Search Acronyms (comma separated, e.g. IGBT, SCR)</label>
              <input
                className="mrc-input"
                value={(editingProduct.acronyms || []).join(', ')}
                onChange={(e) =>
                  setEditingProduct({
                    ...editingProduct,
                    acronyms: e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Short Description</label>
              <textarea
                rows={2}
                className="mrc-input"
                value={editingProduct.shortDescription || ''}
                onChange={(e) => setEditingProduct({ ...editingProduct, shortDescription: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Detailed Description</label>
              <textarea
                rows={4}
                className="mrc-input"
                value={editingProduct.description || ''}
                onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })}
              />
            </div>

            {/* Key-value Technical Specifications */}
            <div className="pt-3 border-t border-[var(--color-border)] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--color-ink)]">Technical Specifications</h3>
                <button
                  type="button"
                  onClick={() => {
                    const specs: ProductSpecification[] = [
                      ...(editingProduct.specifications || []),
                      {
                        id: `spec-${Date.now()}`,
                        name: '',
                        value: '',
                        unit: '',
                        displayOrder: (editingProduct.specifications || []).length + 1,
                      },
                    ];
                    setEditingProduct({ ...editingProduct, specifications: specs });
                  }}
                  className="text-xs font-semibold text-[var(--color-ink)] underline decoration-[var(--color-gold)] underline-offset-4 cursor-pointer"
                >
                  + Add Specification
                </button>
              </div>
              {(editingProduct.specifications || []).map((spec, idx) => (
                <div key={spec.id} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    placeholder="Parameter"
                    className="mrc-input col-span-5 !min-h-[38px] !text-xs"
                    value={spec.name}
                    onChange={(e) => {
                      const next = [...(editingProduct.specifications || [])];
                      next[idx] = { ...spec, name: e.target.value };
                      setEditingProduct({ ...editingProduct, specifications: next });
                    }}
                  />
                  <input
                    placeholder="Value"
                    className="mrc-input col-span-4 !min-h-[38px] !text-xs"
                    value={spec.value}
                    onChange={(e) => {
                      const next = [...(editingProduct.specifications || [])];
                      next[idx] = { ...spec, value: e.target.value };
                      setEditingProduct({ ...editingProduct, specifications: next });
                    }}
                  />
                  <input
                    placeholder="Unit"
                    className="mrc-input col-span-2 !min-h-[38px] !text-xs"
                    value={spec.unit || ''}
                    onChange={(e) => {
                      const next = [...(editingProduct.specifications || [])];
                      next[idx] = { ...spec, unit: e.target.value };
                      setEditingProduct({ ...editingProduct, specifications: next });
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = (editingProduct.specifications || []).filter((_, i) => i !== idx);
                      setEditingProduct({ ...editingProduct, specifications: next });
                    }}
                    className="col-span-1 flex justify-center text-[var(--color-text-muted)] hover:text-[#B42318]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            {/* Variants / Models */}
            <div className="pt-3 border-t border-[var(--color-border)] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--color-ink)]">Models &amp; Variants</h3>
                <button
                  type="button"
                  onClick={() => {
                    const variants: ProductVariant[] = [
                      ...(editingProduct.variants || []),
                      { id: `var-${Date.now()}`, label: '', modelNumber: '', sku: '' },
                    ];
                    setEditingProduct({ ...editingProduct, variants });
                  }}
                  className="text-xs font-semibold text-[var(--color-ink)] underline decoration-[var(--color-gold)] underline-offset-4 cursor-pointer"
                >
                  + Add Model
                </button>
              </div>
              {(editingProduct.variants || []).map((v, idx) => (
                <div key={v.id} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    placeholder="Label"
                    className="mrc-input col-span-4 !min-h-[38px] !text-xs"
                    value={v.label}
                    onChange={(e) => {
                      const next = [...(editingProduct.variants || [])];
                      next[idx] = { ...v, label: e.target.value };
                      setEditingProduct({ ...editingProduct, variants: next });
                    }}
                  />
                  <input
                    placeholder="Model #"
                    className="mrc-input col-span-4 !min-h-[38px] !text-xs"
                    value={v.modelNumber || ''}
                    onChange={(e) => {
                      const next = [...(editingProduct.variants || [])];
                      next[idx] = { ...v, modelNumber: e.target.value };
                      setEditingProduct({ ...editingProduct, variants: next });
                    }}
                  />
                  <input
                    placeholder="SKU"
                    className="mrc-input col-span-3 !min-h-[38px] !text-xs"
                    value={v.sku || ''}
                    onChange={(e) => {
                      const next = [...(editingProduct.variants || [])];
                      next[idx] = { ...v, sku: e.target.value };
                      setEditingProduct({ ...editingProduct, variants: next });
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = (editingProduct.variants || []).filter((_, i) => i !== idx);
                      setEditingProduct({ ...editingProduct, variants: next });
                    }}
                    className="col-span-1 flex justify-center text-[var(--color-text-muted)] hover:text-[#B42318]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            {/* Technical Documents */}
            <div className="pt-3 border-t border-[var(--color-border)] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--color-ink)]">Technical Documents (PDF URLs)</h3>
                <button
                  type="button"
                  onClick={() => {
                    const docs: ProductDocument[] = [
                      ...(editingProduct.documents || []),
                      { id: `doc-${Date.now()}`, title: '', url: '', fileType: 'PDF' },
                    ];
                    setEditingProduct({ ...editingProduct, documents: docs });
                  }}
                  className="text-xs font-semibold text-[var(--color-ink)] underline decoration-[var(--color-gold)] underline-offset-4 cursor-pointer"
                >
                  + Add Document
                </button>
              </div>
              {(editingProduct.documents || []).map((doc, idx) => (
                <div key={doc.id} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    placeholder="Document title"
                    className="mrc-input col-span-5 !min-h-[38px] !text-xs"
                    value={doc.title}
                    onChange={(e) => {
                      const next = [...(editingProduct.documents || [])];
                      next[idx] = { ...doc, title: e.target.value };
                      setEditingProduct({ ...editingProduct, documents: next });
                    }}
                  />
                  <input
                    placeholder="/uploads/... or https://..."
                    className="mrc-input col-span-6 !min-h-[38px] !text-xs"
                    value={doc.url}
                    onChange={(e) => {
                      const next = [...(editingProduct.documents || [])];
                      next[idx] = { ...doc, url: e.target.value };
                      setEditingProduct({ ...editingProduct, documents: next });
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = (editingProduct.documents || []).filter((_, i) => i !== idx);
                      setEditingProduct({ ...editingProduct, documents: next });
                    }}
                    className="col-span-1 flex justify-center text-[var(--color-text-muted)] hover:text-[#B42318]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-[var(--color-border)]">
              <button type="button" onClick={() => setEditingProduct(null)} className="btn-secondary !min-h-[42px]">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary !min-h-[42px]">
                <Save className="w-4 h-4" />
                <span>{saving ? 'Saving...' : 'Save Product'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
