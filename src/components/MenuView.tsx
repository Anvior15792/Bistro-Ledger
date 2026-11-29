import { useMemo, useState } from 'react';
import { Coffee, Edit2, Plus, Search, Trash2, Utensils, X } from 'lucide-react';
import { motion } from 'motion/react';
import { formatCurrency } from '../lib/api.ts';
import type { DietaryTag, MenuCategory, MenuItem } from '../types/restaurant.ts';

interface MenuViewProps {
  items: MenuItem[];
  loading: boolean;
  onCreateItem: (payload: Omit<MenuItem, 'item_id' | 'created_at'>) => Promise<void>;
  onUpdateItem: (id: number, payload: Partial<Omit<MenuItem, 'item_id' | 'created_at'>>) => Promise<void>;
  onDeleteItem: (id: number) => Promise<void>;
}

const CATEGORIES: Array<'All' | MenuCategory> = ['All', 'Appetizers', 'Mains', 'Sides', 'Desserts', 'Beverages'];
const DIETARY_OPTIONS: DietaryTag[] = ['Standard', 'Vegetarian', 'Vegan', 'Gluten-Free', 'Chef Special'];

function DishImage({ item }: { item: MenuItem }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (item.image_url && !imgFailed) {
    return (
      <div className="aspect-[4/3] w-full overflow-hidden bg-slate-900 border-b border-[#1E293B]">
        <img
          src={item.image_url}
          alt={item.name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      </div>
    );
  }

  return (
    <div className="aspect-[4/3] w-full bg-gradient-to-br from-[#0F172A] via-[#0B1120] to-emerald-950/30 border-b border-[#1E293B] flex flex-col items-center justify-center p-4 text-center">
      {item.category === 'Beverages' ? (
        <Coffee className="w-7 h-7 text-emerald-400/70 mb-2" aria-hidden="true" />
      ) : (
        <Utensils className="w-7 h-7 text-emerald-400/70 mb-2" aria-hidden="true" />
      )}
      <span className="font-display text-sm font-semibold text-slate-200 line-clamp-2 max-w-[16ch]">
        {item.name}
      </span>
      <span className="text-xs text-[#94A3B8] mt-1">{item.category}</span>
    </div>
  );
}

export function MenuView({
  items,
  loading,
  onCreateItem,
  onUpdateItem,
  onDeleteItem,
}: MenuViewProps) {
  const [category, setCategory] = useState<'All' | MenuCategory>('All');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const [name, setName] = useState('');
  const [formCategory, setFormCategory] = useState<MenuCategory>('Mains');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [prepTime, setPrepTime] = useState('15');
  const [dietaryTag, setDietaryTag] = useState<DietaryTag>('Standard');
  const [isAvailable, setIsAvailable] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.dietary_tag.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, category, search]);

  const openAddModal = () => {
    setEditingItem(null);
    setName('');
    setFormCategory('Mains');
    setDescription('');
    setPrice('');
    setPrepTime('15');
    setDietaryTag('Standard');
    setIsAvailable(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (item: MenuItem) => {
    setEditingItem(item);
    setName(item.name);
    setFormCategory(item.category);
    setDescription(item.description);
    setPrice(String(item.price));
    setPrepTime(String(item.prep_time_mins));
    setDietaryTag(item.dietary_tag);
    setIsAvailable(item.is_available);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsedPrice = Number(price);
    const parsedPrep = Number(prepTime);
    if (name.trim().length < 2) {
      setFormError('Dish name must be at least 2 characters.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setFormError('Enter a valid non-negative price.');
      return;
    }
    if (!Number.isInteger(parsedPrep) || parsedPrep < 1) {
      setFormError('Preparation time must be at least 1 minute.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingItem) {
        await onUpdateItem(editingItem.item_id, {
          name: name.trim(),
          category: formCategory,
          description: description.trim(),
          price: parsedPrice,
          prep_time_mins: parsedPrep,
          dietary_tag: dietaryTag,
          is_available: isAvailable,
        });
      } else {
        await onCreateItem({
          name: name.trim(),
          category: formCategory,
          description: description.trim(),
          price: parsedPrice,
          prep_time_mins: parsedPrep,
          dietary_tag: dietaryTag,
          is_available: isAvailable,
          image_url: '',
        });
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save menu item.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-x-auto">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                category === cat
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC] border border-transparent'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search dishes..."
              className="pl-9 pr-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] placeholder:text-slate-500 border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 w-56"
            />
          </div>
          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.22)] whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Dish</span>
          </motion.button>
        </div>
      </div>

      {/* Menu Grid */}
      {loading && items.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="glass-panel border border-[#1E293B] rounded-xl h-72 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-panel border border-[#1E293B] rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-[#F8FAFC]">No menu items found</p>
          <p className="text-xs text-[#94A3B8] mt-1">Try another category or add a new dish to the menu catalog.</p>
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={openAddModal}
            className="mt-4 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400"
          >
            Add First Dish
          </motion.button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((item) => (
            <article
              key={item.item_id}
              className={`group glass-panel border border-[#1E293B] hover:border-emerald-500/40 rounded-xl overflow-hidden flex flex-col justify-between transition-all duration-200 ${
                item.is_available ? '' : 'opacity-65'
              }`}
            >
              <div>
                <DishImage item={item} />
                <div className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-base font-semibold text-[#F8FAFC] leading-snug">{item.name}</h3>
                    <span className="font-mono text-sm font-semibold text-emerald-400 tabular-nums shrink-0">
                      {formatCurrency(item.price)}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-[#94A3B8]">
                    <span>{item.category}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="tabular-nums">{item.prep_time_mins} min prep</span>
                    {item.dietary_tag !== 'Standard' && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="text-slate-300">{item.dietary_tag}</span>
                      </>
                    )}
                  </div>
                  {item.description && (
                    <p className="mt-2.5 text-xs text-[#94A3B8] leading-relaxed line-clamp-2">
                      {item.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="px-4 py-3 border-t border-[#1E293B] flex items-center justify-between gap-2 bg-[#0B1120]/50">
                <button
                  type="button"
                  onClick={() => onUpdateItem(item.item_id, { is_available: !item.is_available })}
                  className={`text-xs font-medium px-2.5 py-1 rounded border transition-colors ${
                    item.is_available
                      ? 'text-emerald-300 bg-emerald-500/12 border-emerald-500/30 hover:bg-emerald-500/20'
                      : 'text-rose-300 bg-rose-500/12 border-rose-500/30 hover:bg-rose-500/20'
                  }`}
                >
                  {item.is_available ? 'Available' : 'Unavailable'}
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-slate-800 rounded-md transition-colors"
                    aria-label={`Edit ${item.name}`}
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  {confirmDeleteId === item.item_id ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteItem(item.item_id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2 py-1 text-xs font-medium text-white bg-rose-600 rounded hover:bg-rose-500"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(item.item_id)}
                      className="p-1.5 text-[#94A3B8] hover:text-rose-400 hover:bg-rose-500/10 rounded-md transition-colors"
                      aria-label={`Delete ${item.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Add / Edit Dish Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <motion.form
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onSubmit={handleSave}
            className="bg-[#0F172A]/95 backdrop-blur-xl border border-[#1E293B] rounded-xl w-full max-w-lg overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E293B]">
              <h2 className="text-base font-semibold text-[#F8FAFC]">
                {editingItem ? 'Edit Menu Item' : 'Add New Menu Item'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] rounded-lg"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1">Dish Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Herb-Crusted Rack of Lamb"
                  className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] placeholder:text-slate-500 border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1">Category</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as MenuCategory)}
                    className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                  >
                    {CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1">Dietary Tag</label>
                  <select
                    value={dietaryTag}
                    onChange={(e) => setDietaryTag(e.target.value as DietaryTag)}
                    className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                  >
                    {DIETARY_OPTIONS.map((tag) => (
                      <option key={tag} value={tag}>
                        {tag}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1">Price ($)</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="24.00"
                    className="w-full px-3 py-2 text-sm font-mono bg-[#0B1120] text-[#F8FAFC] placeholder:text-slate-500 border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1">Prep Time (mins)</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={prepTime}
                    onChange={(e) => setPrepTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Key ingredients and culinary preparation notes..."
                  className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] placeholder:text-slate-500 border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAvailable}
                  onChange={(e) => setIsAvailable(e.target.checked)}
                  className="rounded border-slate-600 bg-[#0B1120] text-emerald-500 focus:ring-emerald-500"
                />
                <span>Available for ordering immediately</span>
              </label>

              {formError && (
                <div className="p-2.5 text-xs text-rose-300 bg-rose-500/12 border border-rose-500/30 rounded-lg">
                  {formError}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-[#1E293B] bg-[#090D16]/60 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-300 bg-slate-800 border border-[#1E293B] rounded-lg hover:bg-slate-700"
              >
                Cancel
              </button>
              <motion.button
                type="submit"
                whileTap={{ scale: 0.96 }}
                disabled={submitting}
                className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 disabled:opacity-50"
              >
                {submitting ? 'Saving...' : editingItem ? 'Save Changes' : 'Add Dish'}
              </motion.button>
            </div>
          </motion.form>
        </div>
      )}
    </div>
  );
}
