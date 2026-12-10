import React, { useState, useMemo } from 'react';
import { useERP } from '../../context/ERPContext';
import { Product } from '../../types';
import { 
  Package, 
  Plus, 
  Search, 
  EditPencil, 
  Trash, 
  Filter, 
  WarningTriangle, 
  Box, 
  GraphUp, 
  FloppyDisk,
  Bank,
  Coins,
  Network,
  Printer
} from 'iconoir-react';
import { PrintPriceListModal } from '../Products/PrintPriceListModal';

export const ProductsView: React.FC = () => {
  const { products, addProduct, updateProduct, renameProduct, updateProductCover, mergeProducts, deleteProduct, setProductPrice, hasPermission, requestAdminAuth, systemScope, currentUser } = useERP();
  const isAdmin = currentUser.role === 'admin';
  
  const isOfficial = systemScope === 'official';
  const isCash = systemScope === 'cash';
  const isMerged = systemScope === 'merged';

  const getProductStock = (p: Product) => {
    if (isOfficial) return Number(p.official_stock !== undefined ? p.official_stock : p.stockQuantity) || 0;
    if (isCash) return Number(p.cash_stock !== undefined ? p.cash_stock : 0) || 0;
    return Number(p.total_stock) || ((Number(p.official_stock) || 0) + (Number(p.cash_stock) || 0));
  };

  const getProductPrice = (p: Product) => {
    if (isOfficial) return p.official_price !== undefined ? p.official_price : p.unitPrice;
    if (isCash) return p.cash_price !== undefined ? p.cash_price : p.unitPrice;
    return p.official_price !== undefined ? p.official_price : p.unitPrice;
  };
  const getProductStockValuation = (p: Product) => {
    if (isMerged) {
      const officialStock = Math.max(0, Number(p.official_stock ?? p.stockQuantity) || 0);
      const cashStock = Math.max(0, Number(p.cash_stock) || 0);
      const officialPrice = Number(p.official_price ?? p.unitPrice) || 0;
      const cashPrice = Number(p.cash_price ?? p.unitPrice) || 0;
      return officialStock * officialPrice + cashStock * cashPrice;
    }

    return Math.max(0, getProductStock(p)) * (Number(getProductPrice(p)) || 0);
  };

  // Search & Filters
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'DEFICIT'>('ALL');

  // Modals state
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);
  const [editingProduct, setEditingProduct] = useState<(Omit<Product, 'costPerUnit' | 'unitPrice'> & { costPerUnit?: number | string; unitPrice?: number | string }) | null>(null);
  const [coverEditingProduct, setCoverEditingProduct] = useState<Product | null>(null);
  const [coverEnabled, setCoverEnabled] = useState(false);
  const [coverParentId, setCoverParentId] = useState('');
  const [coverParentSearch, setCoverParentSearch] = useState('');
  const [coverError, setCoverError] = useState('');
  const [isSavingCover, setIsSavingCover] = useState(false);
  const [mergeGroup, setMergeGroup] = useState<Product[] | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [mergeDuplicateId, setMergeDuplicateId] = useState('');
  const [mergeError, setMergeError] = useState('');
  const [mergeSuccess, setMergeSuccess] = useState('');
  const [isMerging, setIsMerging] = useState(false);

  // New Product Form State
  const [newSku, setNewSku] = useState('');
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('General');
  const [newCustomCategory, setNewCustomCategory] = useState('');
  const [newUnit, setNewUnit] = useState<string>('pcs');
  const [newUnitPrice, setNewUnitPrice] = useState<number | string>(3500);
  const [newCostPerUnit, setNewCostPerUnit] = useState<number | string>('');
  const [newStockQuantity, setNewStockQuantity] = useState<number>(500);
  const [newOfficialStock, setNewOfficialStock] = useState<number>(0);
  const [newCashStock, setNewCashStock] = useState<number>(0);
  const [newReorderPoint, setNewReorderPoint] = useState<number>(100);
  const [newLocation, setNewLocation] = useState('Finished Goods Bay A');
  const [newIsCover, setNewIsCover] = useState(false);
  const [newParentProductId, setNewParentProductId] = useState('');

  const availableCoverParents = useMemo(() => products.filter(parent =>
    !parent.is_cover &&
    /^\d+$/.test(String(parent.id)) &&
    !products.some(cover =>
      cover.is_cover &&
      String(cover.parent_product_id) === String(parent.id) &&
      String(cover.id) !== String(editingProduct?.id)
    )
  ), [products, editingProduct?.id]);

  const availableCoverSettingsParents = useMemo(() => products.filter(parent =>
    !parent.is_cover &&
    String(parent.id) !== String(coverEditingProduct?.id) &&
    !products.some(cover =>
      cover.is_cover &&
      String(cover.parent_product_id) === String(parent.id) &&
      String(cover.id) !== String(coverEditingProduct?.id)
    )
  ), [products, coverEditingProduct?.id]);

  const matchingCoverSettingsParents = useMemo(() => {
    const query = coverParentSearch.trim().toLocaleLowerCase();
    return availableCoverSettingsParents.filter(parent =>
      !query ||
      parent.name.toLocaleLowerCase().includes(query) ||
      parent.sku.toLocaleLowerCase().includes(query)
    );
  }, [availableCoverSettingsParents, coverParentSearch]);

  const selectedCoverParent = availableCoverSettingsParents.find(parent =>
    String(parent.id) === coverParentId
  );

  // Unique Categories from products list
  const categoriesList = useMemo(() => {
    const set = new Set<string>();
    products.forEach(p => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  const duplicateProductGroups = useMemo(() => {
    const groups = new Map<string, Product[]>();
    products.forEach(product => {
      const normalizedName = product.name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
      const group = groups.get(normalizedName) ?? [];
      group.push(product);
      groups.set(normalizedName, group);
    });
    return Array.from(groups.values()).filter(group => group.length > 1);
  }, [products]);

  // Analytics Metrics
  const totalProducts = products.length;
  
  const totalStockValuation = useMemo(() => {
    return products.reduce((sum, p) => sum + getProductStockValuation(p), 0);
  }, [products, isOfficial, isCash, isMerged]);

  const lowStockCount = useMemo(() => {
    return products.filter(p => getProductStock(p) <= p.reorderPoint).length;
  }, [products, isOfficial, isCash, isMerged]);

  // Filtered Products List
  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      // Text Search
      const matchesSearch = 
        p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.sku.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (p.category && p.category.toLowerCase().includes(searchTerm.toLowerCase()));

      // Category Filter
      const matchesCategory = selectedCategory === 'ALL' || p.category === selectedCategory;

      // Stock Status Filter
      let matchesStock = true;
      if (stockFilter === 'LOW_STOCK') {
        matchesStock = p.stockQuantity > 0 && p.stockQuantity <= p.reorderPoint;
      } else if (stockFilter === 'DEFICIT') {
        matchesStock = p.stockQuantity <= 0;
      } else if (stockFilter === 'IN_STOCK') {
        matchesStock = p.stockQuantity > p.reorderPoint;
      }

      return matchesSearch && matchesCategory && matchesStock;
    });
  }, [products, searchTerm, selectedCategory, stockFilter]);

  const listedStockValuation = useMemo(() => {
    return filteredProducts.reduce((sum, p) => sum + getProductStockValuation(p), 0);
  }, [filteredProducts, isOfficial, isCash, isMerged]);

  const handleMergeProducts = async (event: React.FormEvent) => {
    event.preventDefault();
    const target = mergeGroup?.find(product => String(product.id) === mergeTargetId);
    const duplicate = mergeGroup?.find(product => String(product.id) === mergeDuplicateId);
    if (!target || !duplicate || target.id === duplicate.id) {
      setMergeError('Choose two different products from this duplicate group.');
      return;
    }

    if (!window.confirm(`Merge "${duplicate.name}" (${duplicate.sku}) into "${target.name}" (${target.sku})? Their Official and Cash stock will be added to the selected product.`)) {
      return;
    }

    setIsMerging(true);
    setMergeError('');
    try {
      await mergeProducts(String(target.id), String(duplicate.id));
      setMergeSuccess(`Merged ${duplicate.sku} into ${target.sku}. Stock and related history were moved.`);
      setMergeGroup(null);
    } catch (error) {
      setMergeError(error instanceof Error ? error.message : 'Unable to merge these products.');
    } finally {
      setIsMerging(false);
    }
  };

  const handleSaveCoverSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!coverEditingProduct) return;
    if (coverEnabled && !coverParentId) {
      setCoverError('Select the parent product for this cover.');
      return;
    }

    setIsSavingCover(true);
    setCoverError('');
    try {
      await updateProductCover(
        String(coverEditingProduct.id),
        coverEnabled,
        coverEnabled ? coverParentId : null
      );
      setCoverEditingProduct(null);
    } catch (error) {
      setCoverError(error instanceof Error ? error.message : 'Unable to update cover settings.');
    } finally {
      setIsSavingCover(false);
    }
  };

  // Open Create Modal
  const handleOpenAddModal = () => {
    setNewSku(`NP-SKU-${Math.floor(1000 + Math.random() * 9000)}`);
    setNewName('');
    setNewCategory('General');
    setNewCustomCategory('');
    setNewUnit('pcs');
    setNewUnitPrice(0);
    setNewCostPerUnit('');
    setNewStockQuantity(500);
    setNewOfficialStock(0);
    setNewCashStock(0);
    setNewReorderPoint(100);
    setNewLocation('Finished Goods Bay A');
    setNewIsCover(false);
    setNewParentProductId('');
    setShowAddModal(true);
  };

  // Submit Create Product
  const handleCreateProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      alert('Product Name is required.');
      return;
    }
    if (newIsCover && !newParentProductId) {
      alert('Select the parent product for this cover.');
      return;
    }

    const finalSku = newSku.trim() || `NP-SKU-${Math.floor(1000 + Math.random() * 9000)}`;
    const finalCategory = newCategory === 'OTHER' ? (newCustomCategory.trim() || 'General') : newCategory;

    addProduct({
      sku: finalSku,
      name: newName.trim(),
      category: finalCategory,
      unit: newUnit,
      unitPrice: Number(newUnitPrice) || 0,
      costPerUnit: Number(newCostPerUnit) || 0,
      stockQuantity: isMerged
        ? (Number(newOfficialStock) || 0) + (Number(newCashStock) || 0)
        : Number(newStockQuantity) || 0,
      official_stock: isMerged ? Number(newOfficialStock) || 0 : (isOfficial ? Number(newStockQuantity) || 0 : 0),
      cash_stock: isMerged ? Number(newCashStock) || 0 : (isCash ? Number(newStockQuantity) || 0 : 0),
      reorderPoint: Number(newReorderPoint) || 100,
      location: newLocation.trim() || 'Finished Goods Bay A',
      is_cover: newIsCover,
      parent_product_id: newIsCover ? newParentProductId : null,
    });

    setShowAddModal(false);
    setNewIsCover(false);
    setNewParentProductId('');
    alert(`New product "${newName}" created successfully and added to master catalog!`);
  };

  // Submit Edit Product
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingProduct) {
      let sanitized: Product = {
        ...editingProduct,
        unitPrice: Number(editingProduct.unitPrice) || 0,
        costPerUnit: Number(editingProduct.costPerUnit) || 0,
        stockQuantity: Number(editingProduct.stockQuantity) || 0,
        reorderPoint: Number(editingProduct.reorderPoint) || 0
      };
      if (isMerged) {
        sanitized = {
          ...sanitized,
          official_stock: Number(editingProduct.official_stock) || 0,
          cash_stock: Number(editingProduct.cash_stock) || 0,
          stockQuantity: (Number(editingProduct.official_stock) || 0) + (Number(editingProduct.cash_stock) || 0),
        };
      } else if (isOfficial) {
        sanitized.official_stock = sanitized.stockQuantity;
      } else {
        sanitized.cash_stock = sanitized.stockQuantity;
      }
      try {
        const result = await updateProduct(sanitized);
        setEditingProduct(null);
        alert(result === 'queued'
          ? `Product "${sanitized.name}" was updated locally and queued for backend sync.`
          : `Product "${sanitized.name}" details updated successfully!`);
      } catch (error) {
        alert(error instanceof Error ? `Unable to update product: ${error.message}` : 'Unable to update product.');
      }
    }
  };

  return (
    <div className="space-y-6 font-sans select-none">
      {/* Top Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-3 border-b border-[#c5c6cd]">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-[#091426] flex items-center gap-2">
              <Package className="w-6 h-6 text-sky-600" />
              Master Product Catalog & Inventory Management
            </h2>
          </div>
          <p className="text-xs text-[#45474c] mt-0.5">
            Register, edit, update prices, manage stock quantities, and audit warehouse SKU records
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowPrintModal(true)}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-[#091426] text-xs font-bold rounded flex items-center gap-1.5 transition-colors cursor-pointer border border-[#c5c6cd] uppercase tracking-wider shadow-2xs"
            title="Print master product catalog and price list"
          >
            <Printer className="w-4 h-4 text-[#45474c]" />
            <span>Print Price List</span>
          </button>

          {hasPermission('manage_products') && (
            <button
              onClick={handleOpenAddModal}
              className="px-4 py-2 bg-[#091426] text-white text-xs font-bold rounded flex items-center gap-1.5 hover:bg-[#122442] shadow-sm transition-colors uppercase tracking-wider"
            >
              <Plus className="w-4 h-4 text-emerald-400" />
              + Register New Product Item
            </button>
          )}
        </div>
      </div>

      {/* Analytics KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Products */}
        <div className="bg-white border border-[#c5c6cd] p-4 rounded shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold text-[#45474c] uppercase tracking-wider block">Total Catalog Products</span>
            <span className="text-2xl font-black font-mono-data text-[#091426] mt-1 block">
              {totalProducts} <span className="text-xs font-normal text-slate-500">Items</span>
            </span>
          </div>
          <div className="p-3 bg-sky-50 text-sky-700 rounded border border-sky-200">
            <Box className="w-5 h-5" />
          </div>
        </div>

        {/* Total Stock Valuation */}
        {isAdmin && <div className="bg-white border border-[#c5c6cd] p-4 rounded shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold text-[#45474c] uppercase tracking-wider block">Stock Valuation (Retail)</span>
            <span className="text-2xl font-black font-mono-data text-emerald-700 mt-1 block">
              ₦{totalStockValuation.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="p-3 bg-emerald-50 text-emerald-700 rounded border border-emerald-200">
            <GraphUp className="w-5 h-5" />
          </div>
        </div>}

        {/* Low Stock Alerts */}
        <div className="bg-white border border-[#c5c6cd] p-4 rounded shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold text-[#45474c] uppercase tracking-wider block">Low Stock Alerts</span>
            <span className="text-2xl font-black font-mono-data text-amber-600 mt-1 block">
              {lowStockCount} <span className="text-xs font-normal text-slate-500">SKUs</span>
            </span>
          </div>
          <div className="p-3 bg-amber-50 text-amber-700 rounded border border-amber-200">
            <WarningTriangle className="w-5 h-5" />
          </div>
        </div>

        {/* Active Categories */}
        <div className="bg-white border border-[#c5c6cd] p-4 rounded shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold text-[#45474c] uppercase tracking-wider block">Product Categories</span>
            <span className="text-2xl font-black font-mono-data text-purple-800 mt-1 block">
              {categoriesList.length} <span className="text-xs font-normal text-slate-500">Categories</span>
            </span>
          </div>
          <div className="p-3 bg-purple-50 text-purple-700 rounded border border-purple-200">
            <Package className="w-5 h-5" />
          </div>
        </div>
      </div>

      {mergeSuccess && (
        <div className="flex items-center justify-between gap-3 rounded border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
          <span>{mergeSuccess}</span>
          <button onClick={() => setMergeSuccess('')} className="font-bold hover:underline">Dismiss</button>
        </div>
      )}

      <section className="rounded border border-amber-300 bg-amber-50 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-amber-950">Duplicate Product Names</h3>
            <p className="mt-1 text-xs text-amber-900">Exact names are grouped after trimming/collapsing spaces and ignoring letter case. All roles can merge duplicates here.</p>
          </div>
          <span className="rounded bg-white px-2 py-1 text-xs font-bold text-amber-900">{duplicateProductGroups.length} duplicate groups</span>
        </div>
        {duplicateProductGroups.length === 0 ? (
          <p className="rounded border border-amber-200 bg-white p-3 text-xs text-slate-600">No duplicate product names found.</p>
        ) : (
          <div className="space-y-2">
            {duplicateProductGroups.map(group => (
              <div key={group.map(product => product.id).join('-')} className="flex flex-col gap-2 rounded border border-amber-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-900">{group[0].name} <span className="font-normal text-slate-500">({group.length} products)</span></p>
                  <p className="mt-1 text-[11px] text-slate-600">
                    {group.map(product => `${product.sku} — Official ${Number(product.official_stock) || 0}, Cash ${Number(product.cash_stock) || 0}`).join(' | ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMergeGroup(group);
                    setMergeTargetId(String(group[0].id));
                    setMergeDuplicateId(String(group[1].id));
                    setMergeError('');
                  }}
                  className="shrink-0 rounded bg-amber-800 px-3 py-2 text-xs font-bold text-white hover:bg-amber-900"
                >
                  Review & Merge
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Filter & Control Bar */}
      <div className="bg-white border border-[#c5c6cd] p-3.5 rounded shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search product name, SKU code, category..."
              className="w-full pl-9 pr-8 py-1.5 border border-[#c5c6cd] rounded text-xs text-[#091426] font-semibold bg-white focus:outline-none focus:border-[#091426]"
            />
            {searchTerm && (
              <button onClick={() => setSearchTerm('')} className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 text-xs font-bold">
                ✕
              </button>
            )}
          </div>

          {/* Category Filter & Stock Filter */}
          <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
            <div className="flex items-center gap-1.5 text-xs text-[#45474c] font-bold">
              <Filter className="w-3.5 h-3.5 text-slate-500" />
              <span>Category:</span>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="border border-[#c5c6cd] px-2.5 py-1.5 rounded text-xs bg-white text-[#091426] font-bold focus:outline-none"
              >
                <option value="ALL">All Categories ({products.length})</option>
                {categoriesList.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 text-xs text-[#45474c] font-bold">
              <span>Stock Status:</span>
              <select
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value as any)}
                className="border border-[#c5c6cd] px-2.5 py-1.5 rounded text-xs bg-white text-[#091426] font-bold focus:outline-none"
              >
                <option value="ALL">All Stock Levels</option>
                <option value="IN_STOCK">In Stock (Healthy)</option>
                <option value="LOW_STOCK">Low Stock Alert</option>
                <option value="DEFICIT">Out of Stock / Deficit</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Main Master Product Table */}
      <div className="bg-white border border-[#c5c6cd] rounded shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#eef4ff] border-b border-[#c5c6cd] font-bold text-[#45474c] uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3 border-r border-[#c5c6cd]">SKU Code</th>
                <th className="p-3 border-r border-[#c5c6cd]">Product Name & Category</th>
                <th className="p-3 border-r border-[#c5c6cd]">Selling Unit</th>
                {isMerged ? (
                  <>
                    <th className="p-3 border-r border-[#c5c6cd] text-right text-blue-900">Official Price (₦)</th>
                    <th className="p-3 border-r border-[#c5c6cd] text-right text-emerald-800">Cash Price (₦)</th>
                    <th className="p-3 border-r border-[#c5c6cd] text-right text-blue-900">Official Stock</th>
                    <th className="p-3 border-r border-[#c5c6cd] text-right text-emerald-800">Cash Stock</th>
                    <th className="p-3 border-r border-[#c5c6cd] text-right font-black">Total Stock</th>
                  </>
                ) : (
                  <>
                    <th className="p-3 border-r border-[#c5c6cd] text-right">Unit Price (₦)</th>
                    <th className="p-3 border-r border-[#c5c6cd] text-right">Cost Price (₦)</th>
                    {isAdmin ? (
                      <>
                        <th className="p-3 border-r border-[#c5c6cd] text-right text-blue-900">Official Stock</th>
                        <th className="p-3 border-r border-[#c5c6cd] text-right text-emerald-800">Cash Stock</th>
                        <th className="p-3 border-r border-[#c5c6cd] text-right font-black">Total Stock</th>
                      </>
                    ) : (
                      <th className="p-3 border-r border-[#c5c6cd] text-right">Available Stock</th>
                    )}
                  </>
                )}
                {isAdmin && <th className="p-3 border-r border-[#c5c6cd] text-right">Stock Value (Selling Price)</th>}
                <th className="p-3 border-r border-[#c5c6cd] text-center">Reorder Level</th>
                <th className="p-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#c5c6cd]/50">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={(isMerged || isAdmin ? 10 : 8) + (isAdmin ? 1 : 0)} className="p-10 text-center text-slate-500 italic space-y-2">
                    <Package className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="font-bold">No product items found in catalog matching your filters.</p>
                    <p className="text-xs text-slate-400">Try clearing your search query or add a new product item.</p>
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const currentStockVal = getProductStock(p);
                  const isLowStock = currentStockVal <= p.reorderPoint && currentStockVal > 0;
                  const isDeficit = currentStockVal <= 0;
                  const currentPriceVal = getProductPrice(p);

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      {/* SKU */}
                      <td className="p-3 border-r border-[#c5c6cd]/50 font-mono-data font-bold text-sky-800 text-xs">
                        {p.sku}
                      </td>

                      {/* Product Name & Category */}
                      <td className="p-3 border-r border-[#c5c6cd]/50">
                        <div className="font-bold text-[#091426] text-xs">{p.name}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="px-1.5 py-0.5 bg-slate-100 text-slate-700 border border-slate-200 rounded font-bold text-[10px] uppercase">
                            {p.category || 'General'}
                          </span>
                          {p.is_cover && (
                            <span className="px-1.5 py-0.5 bg-sky-50 text-sky-800 border border-sky-200 rounded font-bold text-[10px] uppercase">
                              Cover for {products.find(parent => String(parent.id) === String(p.parent_product_id))?.sku || 'product'}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Selling Unit */}
                      <td className="p-3 border-r border-[#c5c6cd]/50 font-bold text-slate-700 uppercase">
                        {p.unit}
                      </td>

                      {/* Selling Price & Stock rendering */}
                      {isMerged ? (
                        <>
                          <td className="p-3 border-r border-[#c5c6cd]/50 text-right font-mono-data font-bold text-blue-900">
                            ₦{Number(p.official_price ?? p.unitPrice ?? 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="p-3 border-r border-[#c5c6cd]/50 text-right font-mono-data font-bold text-emerald-800">
                            ₦{Number(p.cash_price ?? p.unitPrice ?? 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="p-3 border-r border-[#c5c6cd]/50 text-right font-mono-data font-semibold text-blue-900">
                            {(p.official_stock ?? p.stockQuantity).toLocaleString()} {p.unit}
                          </td>
                          <td className="p-3 border-r border-[#c5c6cd]/50 text-right font-mono-data font-semibold text-emerald-800">
                            {(p.cash_stock ?? 0).toLocaleString()} {p.unit}
                          </td>
                          <td className="p-3 border-r border-[#c5c6cd]/50 text-right font-mono-data font-bold text-slate-900">
                            {currentStockVal.toLocaleString()} {p.unit}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="p-3 border-r border-[#c5c6cd]/50 text-right font-mono-data font-extrabold text-emerald-800 text-xs">
                            {currentPriceVal !== null && (currentPriceVal || 0) > 0 ? (
                              `₦${Number(currentPriceVal).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`
                            ) : (
                              <span className="text-[10px] text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 font-bold">
                                Unpriced
                              </span>
                            )}
                          </td>
                          <td className="p-3 border-r border-[#c5c6cd]/50 text-right font-mono-data font-bold text-slate-600 text-xs">
                            ₦{(p.costPerUnit || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                          </td>
                          {isAdmin ? (
                            <>
                              <td className="border-r border-[#c5c6cd]/50 p-3 text-right font-mono-data font-semibold text-blue-900">
                                {(Number(p.official_stock ?? (isOfficial ? p.stockQuantity : 0)) || 0).toLocaleString()} {p.unit}
                              </td>
                              <td className="border-r border-[#c5c6cd]/50 p-3 text-right font-mono-data font-semibold text-emerald-800">
                                {(Number(p.cash_stock ?? (isCash ? p.stockQuantity : 0)) || 0).toLocaleString()} {p.unit}
                              </td>
                              <td className="border-r border-[#c5c6cd]/50 p-3 text-right font-mono-data font-black text-slate-900">
                                {((Number(p.official_stock ?? (isOfficial ? p.stockQuantity : 0)) || 0) + (Number(p.cash_stock ?? (isCash ? p.stockQuantity : 0)) || 0)).toLocaleString()} {p.unit}
                              </td>
                            </>
                          ) : (
                            <td className="p-3 border-r border-[#c5c6cd]/50 text-right font-mono-data">
                              <span className={`px-2 py-0.5 rounded font-black text-xs inline-block ${
                                isDeficit
                                  ? 'bg-purple-100 text-purple-900 border border-purple-300'
                                  : isLowStock
                                  ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                  : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                              }`}>
                                {currentStockVal.toLocaleString()} {p.unit}
                              </span>
                            </td>
                          )}
                        </>
                      )}

                      {isAdmin && (
                        <td className="p-3 border-r border-[#c5c6cd]/50 text-right font-mono-data font-bold text-emerald-800">
                          ₦{getProductStockValuation(p).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                        </td>
                      )}

                      {/* Reorder Level */}
                      <td className="p-3 border-r border-[#c5c6cd]/50 text-center font-mono-data font-bold text-slate-600">
                        {p.reorderPoint} {p.unit}
                      </td>

                      {/* Actions */}
                      <td className="p-3 text-center">
                        <button
                          type="button"
                          onClick={async () => {
                            const value = window.prompt(`Edit product name for ${p.sku}:`, p.name);
                            if (value === null || !value.trim() || value.trim() === p.name) return;
                            try {
                              const result = await renameProduct(p.id, value);
                              alert(result === 'queued' ? 'Product name was updated locally and queued for backend sync.' : 'Product name updated successfully.');
                            } catch (error) {
                              alert(`Could not update product name: ${error instanceof Error ? error.message : error}`);
                            }
                          }}
                          className="mb-1 rounded border border-sky-300 bg-sky-50 px-2 py-1 text-[10px] font-bold text-sky-900 hover:bg-sky-100"
                          title="Edit product name"
                        >
                          Edit Name
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCoverEditingProduct(p);
                            setCoverEnabled(Boolean(p.is_cover));
                            setCoverParentId(String(p.parent_product_id ?? ''));
                            setCoverParentSearch('');
                            setCoverError('');
                          }}
                          className="mb-1 ml-1 rounded border border-violet-300 bg-violet-50 px-2 py-1 text-[10px] font-bold text-violet-900 hover:bg-violet-100"
                          title="Mark this product as a cover or change its parent"
                        >
                          {p.is_cover ? 'Edit Cover' : 'Mark as Cover'}
                        </button>
                        {hasPermission('manage_products') ? (
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => setEditingProduct({
                                ...p,
                                costPerUnit: (p.costPerUnit && p.costPerUnit !== 0) ? p.costPerUnit : '',
                                unitPrice: (p.unitPrice && p.unitPrice !== 0) ? p.unitPrice : '',
                                official_stock: p.official_stock ?? (systemScope === 'official' ? p.stockQuantity : 0),
                                cash_stock: p.cash_stock ?? (systemScope === 'cash' ? p.stockQuantity : 0),
                              })}
                              className="px-2 py-1 bg-[#091426] text-white rounded text-[11px] font-bold flex items-center gap-1 hover:opacity-90 transition-opacity"
                              title="Edit product details, including cover-parent settings"
                            >
                              <EditPencil className="w-3 h-3 text-sky-400" />
                              Edit / Cover
                            </button>
                            <button
                              onClick={() => {
                                requestAdminAuth({
                                  title: 'Delete Product Catalog Entry',
                                  description: `Product "${p.name}" (${p.sku})`,
                                  warning: 'This product will be archived and hidden from sales checkouts.',
                                  onConfirm: () => deleteProduct(p.id)
                                });
                              }}
                              className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                              title="Delete Product (Admin PIN Required)"
                            >
                              <Trash className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              const val = window.prompt(
                                `Set shared Official and Cash catalog price for "${p.name}":`,
                                String(getProductPrice(p) ?? '')
                              );
                              if (val === null || val.trim() === '') return;
                              const num = Number(val);
                              if (Number.isFinite(num) && num >= 0) {
                                setProductPrice(p.id, num).catch(error => {
                                  alert(`Could not update product price: ${error instanceof Error ? error.message : error}`);
                                });
                              } else {
                                alert('Please enter a valid price of zero or greater.');
                              }
                            }}
                            className="px-2 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded text-[10px] font-bold shadow-2xs"
                            title="Edit the shared Official and Cash catalog price"
                          >
                            {getProductPrice(p) === null || getProductPrice(p) === undefined || getProductPrice(p) === 0 ? 'Set Price' : 'Edit Price'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {isAdmin && filteredProducts.length > 0 && (
              <tfoot className="border-t-2 border-slate-400 bg-slate-100 font-bold text-slate-900">
                <tr>
                  <td colSpan={isMerged || isAdmin ? 8 : 6} className="p-3 text-right uppercase tracking-wide">
                    Cumulative stock value (selling price)
                  </td>
                  <td className="p-3 text-right font-mono-data text-indigo-900">
                    ₦{listedStockValuation.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                  </td>
                  <td colSpan={2} className="p-3 text-right text-xs">
                    {filteredProducts.length} items
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Modal: Register New Product */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-[#c5c6cd] rounded-lg shadow-2xl max-w-lg w-full p-5 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center pb-2.5 border-b border-slate-200 flex-shrink-0">
              <h3 className="font-bold text-sm text-[#091426] flex items-center gap-2">
                <Package className="w-4 h-4 text-sky-600" />
                Register New Manufactured Product
              </h3>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateProduct} className="space-y-3.5 text-xs flex-1 overflow-y-auto pr-1">
              <div>
                <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">
                  Product Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 20 Litre Heavy Duty Industrial Bucket with Lid"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full border border-[#c5c6cd] p-2 text-xs rounded font-semibold bg-white text-[#091426] focus:outline-none focus:border-[#091426]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">
                    SKU Code *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. NP-BKT-020"
                    value={newSku}
                    onChange={(e) => setNewSku(e.target.value)}
                    className="w-full border border-[#c5c6cd] p-2 text-xs font-mono-data uppercase rounded bg-white text-[#091426] focus:outline-none focus:border-[#091426]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">
                    Category
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full border border-[#c5c6cd] p-2 text-xs rounded bg-white font-bold text-[#091426] focus:outline-none focus:border-[#091426]"
                  >
                    <option value="General">General</option>
                    <option value="CONTAINERS & BUCKETS">CONTAINERS & BUCKETS</option>
                    <option value="JERRYCANS">JERRYCANS</option>
                    <option value="INDUSTRIAL CRATES">INDUSTRIAL CRATES</option>
                    <option value="HOUSEHOLD UTILITIES">HOUSEHOLD UTILITIES</option>
                    <option value="WATER TANKS">WATER TANKS</option>
                    <option value="OTHER">+ Add Custom Category...</option>
                  </select>
                </div>
              </div>

              {newCategory === 'OTHER' && (
                <div>
                  <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">
                    Custom Category Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. AGRICULTURAL TRAYS"
                    value={newCustomCategory}
                    onChange={(e) => setNewCustomCategory(e.target.value)}
                    className="w-full border border-[#c5c6cd] p-2 text-xs rounded bg-white text-[#091426] focus:outline-none focus:border-[#091426]"
                  />
                </div>
              )}

              <div className="rounded border border-sky-200 bg-sky-50 p-3 space-y-2">
                <label className="flex items-center gap-2 font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={newIsCover}
                    onChange={event => {
                      setNewIsCover(event.target.checked);
                      if (!event.target.checked) setNewParentProductId('');
                    }}
                  />
                  This product is a cover for another item
                </label>
                {newIsCover && (
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Parent product *</label>
                    <select
                      required
                      value={newParentProductId}
                      onChange={event => setNewParentProductId(event.target.value)}
                      className="w-full rounded border border-slate-300 bg-white p-2 text-xs text-slate-900"
                    >
                      <option value="">Select parent product</option>
                      {availableCoverParents.map(parent => (
                        <option key={parent.id} value={parent.id}>{parent.sku} — {parent.name}</option>
                      ))}
                    </select>
                    <p className="mt-1 text-[10px] text-slate-600">This cover keeps its own stock. Selling one parent item consumes one cover.</p>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">
                  Production / Cost Price (₦)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={newCostPerUnit || ''}
                  onChange={(e) => setNewCostPerUnit(e.target.value)}
                  placeholder="0.00"
                  className="w-full border border-[#c5c6cd] p-2 text-xs font-mono-data rounded bg-white text-[#091426] focus:outline-none focus:border-[#091426]"
                />
                <p className="text-[10px] text-slate-500 mt-1">Selling price is set dynamically during sales dispatch / invoice creation.</p>
              </div>

              <div className={`grid ${isMerged ? 'grid-cols-4' : 'grid-cols-3'} gap-3`}>
                <div>
                  <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">
                    Selling Unit
                  </label>
                  <select
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    className="w-full border border-[#c5c6cd] p-2 text-xs rounded bg-white font-bold text-[#091426]"
                  >
                    <option value="pcs">pcs (Pieces)</option>
                    <option value="doz">doz (Dozen)</option>
                    <option value="ctn">ctn (Carton)</option>
                    <option value="bundle">bundle (Bundle)</option>
                    <option value="set">set (Set)</option>
                    <option value="unit">unit (Unit)</option>
                  </select>
                </div>

                {isMerged ? (
                  <>
                    <div>
                      <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">Official Initial Stock</label>
                      <input
                        type="number"
                        step="any"
                        value={newOfficialStock}
                        onChange={event => setNewOfficialStock(Number(event.target.value) || 0)}
                        className="w-full border border-[#c5c6cd] p-2 text-xs font-mono-data rounded bg-white text-[#091426]"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">Cash Initial Stock</label>
                      <input
                        type="number"
                        step="any"
                        value={newCashStock}
                        onChange={event => setNewCashStock(Number(event.target.value) || 0)}
                        className="w-full border border-[#c5c6cd] p-2 text-xs font-mono-data rounded bg-white text-[#091426]"
                      />
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">Initial Stock</label>
                    <input
                      type="number"
                      step="any"
                      value={newStockQuantity}
                      onChange={(e) => setNewStockQuantity(parseFloat(e.target.value) || 0)}
                      className="w-full border border-[#c5c6cd] p-2 text-xs font-mono-data rounded bg-white text-[#091426]"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">
                    Reorder Threshold
                  </label>
                  <input
                    type="number"
                    value={newReorderPoint}
                    onChange={(e) => setNewReorderPoint(parseFloat(e.target.value) || 0)}
                    className="w-full border border-[#c5c6cd] p-2 text-xs font-mono-data rounded bg-white text-[#091426]"
                  />
                </div>
              </div>



              <div className="pt-3 border-t flex justify-end gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-bold rounded hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#091426] text-white text-xs font-bold rounded hover:opacity-90 flex items-center gap-1.5"
                >
                  <FloppyDisk className="w-3.5 h-3.5 text-emerald-400" />
                  Save Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Existing Product */}
      {editingProduct && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-[#c5c6cd] rounded-lg shadow-2xl max-w-lg w-full p-5 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center pb-2.5 border-b border-slate-200 flex-shrink-0">
              <h3 className="font-bold text-sm text-[#091426] flex items-center gap-2">
                <EditPencil className="w-4 h-4 text-sky-600" />
                Edit Product Details & Cover Link: {editingProduct.name}
              </h3>
              <button onClick={() => setEditingProduct(null)} className="text-slate-400 hover:text-slate-600 font-bold">
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5 text-xs flex-1 overflow-y-auto pr-1">
              <div>
                <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">
                  Product Name *
                </label>
                <input
                  type="text"
                  required
                  value={editingProduct.name}
                  onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                  className="w-full border border-[#c5c6cd] p-2 text-xs rounded font-semibold bg-white text-[#091426] focus:outline-none focus:border-[#091426]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">
                    SKU Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingProduct.sku}
                    onChange={(e) => setEditingProduct({ ...editingProduct, sku: e.target.value })}
                    className="w-full border border-[#c5c6cd] p-2 text-xs font-mono-data uppercase rounded bg-white text-[#091426] focus:outline-none focus:border-[#091426]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">
                    Category
                  </label>
                  <input
                    type="text"
                    value={editingProduct.category ?? ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, category: e.target.value })}
                    className="w-full border border-[#c5c6cd] p-2 text-xs rounded bg-white text-[#091426] focus:outline-none focus:border-[#091426]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">
                    Selling Price (₦) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    placeholder="0.00"
                    value={editingProduct.unitPrice === 0 ? '' : (editingProduct.unitPrice ?? '')}
                    onChange={(e) => setEditingProduct({ ...editingProduct, unitPrice: e.target.value })}
                    className="w-full border border-[#c5c6cd] p-2 text-xs font-mono-data font-bold rounded bg-white text-[#091426] focus:outline-none focus:border-[#091426]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">
                    Cost Price (₦)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="0.00"
                    value={editingProduct.costPerUnit === 0 ? '' : (editingProduct.costPerUnit ?? '')}
                    onChange={(e) => setEditingProduct({ ...editingProduct, costPerUnit: e.target.value })}
                    className="w-full border border-[#c5c6cd] p-2 text-xs font-mono-data rounded bg-white text-[#091426] focus:outline-none focus:border-[#091426]"
                  />
                </div>
              </div>

              <div className="rounded border border-sky-200 bg-sky-50 p-3 space-y-2">
                <label className="flex items-center gap-2 font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={Boolean(editingProduct.is_cover)}
                    onChange={event => setEditingProduct({
                      ...editingProduct,
                      is_cover: event.target.checked,
                      parent_product_id: event.target.checked ? editingProduct.parent_product_id ?? '' : null,
                    })}
                  />
                  This product is a cover for another item
                </label>
                {editingProduct.is_cover && (
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Parent product *</label>
                    <select
                      required
                      value={String(editingProduct.parent_product_id ?? '')}
                      onChange={event => setEditingProduct({ ...editingProduct, parent_product_id: event.target.value })}
                      className="w-full rounded border border-slate-300 bg-white p-2 text-xs text-slate-900"
                    >
                      <option value="">Select parent product</option>
                      {availableCoverParents.map(parent => (
                        <option key={parent.id} value={parent.id}>{parent.sku} — {parent.name}</option>
                      ))}
                    </select>
                    <p className="mt-1 text-[10px] text-slate-600">Selling one parent item consumes one cover from this product’s independent stock.</p>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">
                    Selling Unit
                  </label>
                  <select
                    value={editingProduct.unit || 'pcs'}
                    onChange={(e) => setEditingProduct({ ...editingProduct, unit: e.target.value })}
                    className="w-full border border-[#c5c6cd] p-2 text-xs rounded bg-white font-bold text-[#091426]"
                  >
                    <option value="pcs">pcs (Pieces)</option>
                    <option value="doz">doz (Dozen)</option>
                    <option value="ctn">ctn (Carton)</option>
                    <option value="bundle">bundle (Bundle)</option>
                    <option value="set">set (Set)</option>
                    <option value="unit">unit (Unit)</option>
                  </select>
                </div>

                {isMerged ? (
                  <>
                    <div>
                      <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">Official Stock</label>
                      <input
                        type="number"
                        step="any"
                        value={editingProduct.official_stock ?? 0}
                        onChange={event => setEditingProduct({ ...editingProduct, official_stock: Number(event.target.value) || 0 })}
                        className="w-full border border-[#c5c6cd] p-2 text-xs font-mono-data rounded bg-white text-[#091426]"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">Cash Stock</label>
                      <input
                        type="number"
                        step="any"
                        value={editingProduct.cash_stock ?? 0}
                        onChange={event => setEditingProduct({ ...editingProduct, cash_stock: Number(event.target.value) || 0 })}
                        className="w-full border border-[#c5c6cd] p-2 text-xs font-mono-data rounded bg-white text-[#091426]"
                      />
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">
                      Current Stock
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={editingProduct.stockQuantity ?? 0}
                      onChange={event => {
                        const stockQuantity = Number(event.target.value) || 0;
                        setEditingProduct({
                          ...editingProduct,
                          stockQuantity,
                          ...(isOfficial ? { official_stock: stockQuantity } : { cash_stock: stockQuantity }),
                        });
                      }}
                      className="w-full border border-[#c5c6cd] p-2 text-xs font-mono-data rounded bg-white text-[#091426]"
                    />
                    <p className="mt-1 text-[10px] text-slate-500">Updates this system’s stock and records an adjustment.</p>
                  </div>
                )}

                <div>
                  <label className="block font-bold text-[#45474c] mb-1 uppercase tracking-wider text-[11px]">
                    Reorder Threshold
                  </label>
                  <input
                    type="number"
                    value={editingProduct.reorderPoint ?? 10}
                    onChange={(e) => setEditingProduct({ ...editingProduct, reorderPoint: parseFloat(e.target.value) || 0 })}
                    className="w-full border border-[#c5c6cd] p-2 text-xs font-mono-data rounded bg-white text-[#091426]"
                  />
                </div>
              </div>



              <div className="pt-3 border-t flex justify-end gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-bold rounded hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#091426] text-white text-xs font-bold rounded hover:opacity-90 flex items-center gap-1.5"
                >
                  <FloppyDisk className="w-3.5 h-3.5 text-emerald-400" />
                  Update Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {coverEditingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg space-y-4 rounded-lg border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Cover Settings: {coverEditingProduct.name}</h3>
                <p className="mt-1 text-xs text-slate-600">Available to all roles. This changes only the cover relationship, not product price or stock.</p>
              </div>
              <button
                type="button"
                onClick={() => setCoverEditingProduct(null)}
                disabled={isSavingCover}
                className="font-bold text-slate-500 hover:text-slate-900 disabled:opacity-50"
                aria-label="Close cover settings"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleSaveCoverSettings} className="space-y-4">
              <label className="flex items-start gap-2 rounded border border-sky-200 bg-sky-50 p-3 text-xs font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={coverEnabled}
                  onChange={event => {
                    setCoverEnabled(event.target.checked);
                    setCoverError('');
                  }}
                  className="mt-0.5"
                />
                <span>This product is a cover for another item</span>
              </label>
              {coverEnabled ? (
                <div className="space-y-2">
                  <label htmlFor="cover-parent-search" className="block text-xs font-bold text-slate-700">Search parent product by name or SKU</label>
                  <input
                    id="cover-parent-search"
                    type="search"
                    value={coverParentSearch}
                    onChange={event => setCoverParentSearch(event.target.value)}
                    placeholder="Search parent by name or SKU"
                    aria-label="Search parent products by name or SKU"
                    className="w-full rounded border border-slate-300 bg-white p-2 text-xs font-normal"
                  />
                  {selectedCoverParent ? (
                    <p className="text-xs font-semibold text-violet-800">
                      Selected parent: {selectedCoverParent.sku} — {selectedCoverParent.name}
                    </p>
                  ) : (
                    <p className="text-xs text-slate-600">Select a parent item from the matching results below.</p>
                  )}
                  <div className="max-h-48 overflow-y-auto rounded border border-slate-200 bg-white" aria-label="Matching parent products">
                    {matchingCoverSettingsParents.length ? matchingCoverSettingsParents.map(parent => {
                      const isSelected = String(parent.id) === coverParentId;
                      return (
                        <button
                          key={parent.id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => setCoverParentId(String(parent.id))}
                          className={`block w-full border-b border-slate-100 px-3 py-2 text-left text-xs last:border-b-0 ${
                            isSelected ? 'bg-violet-100 font-bold text-violet-900' : 'text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          <span className="font-mono font-bold">{parent.sku}</span>
                          <span> — {parent.name}</span>
                        </button>
                      );
                    }) : (
                      <p className="p-3 text-xs text-slate-500">No parent products match this search.</p>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600">The cover keeps independent stock; selling one parent item deducts one cover.</p>
                </div>
              ) : (
                <p className="rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">This product will be unlinked from its parent and treated as an independent item.</p>
              )}
              {coverError && <p role="alert" className="rounded border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">{coverError}</p>}
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={() => setCoverEditingProduct(null)}
                  disabled={isSavingCover}
                  className="rounded border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingCover}
                  className="rounded bg-violet-800 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {isSavingCover ? 'Saving…' : 'Save Cover Settings'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {mergeGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg space-y-4 rounded-lg border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Merge Duplicate Products</h3>
                <p className="mt-1 text-xs text-slate-600">Choose which record to keep. Its SKU, prices, category, and cover settings remain unchanged.</p>
              </div>
              <button type="button" onClick={() => setMergeGroup(null)} className="font-bold text-slate-500 hover:text-slate-900" aria-label="Close merge dialog">×</button>
            </div>
            <form onSubmit={handleMergeProducts} className="space-y-3">
              <label className="block text-xs font-bold text-slate-700">
                Keep this product
                <select
                  required
                  value={mergeTargetId}
                  onChange={event => {
                    setMergeTargetId(event.target.value);
                    if (event.target.value === mergeDuplicateId) {
                      setMergeDuplicateId(mergeGroup.find(product => String(product.id) !== event.target.value)?.id.toString() ?? '');
                    }
                  }}
                  className="mt-1 w-full rounded border border-slate-300 bg-white p-2 text-xs"
                >
                  {mergeGroup.map(product => <option key={product.id} value={product.id}>{product.sku} — {product.name}</option>)}
                </select>
              </label>
              <label className="block text-xs font-bold text-slate-700">
                Merge this duplicate into it
                <select
                  required
                  value={mergeDuplicateId}
                  onChange={event => setMergeDuplicateId(event.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 bg-white p-2 text-xs"
                >
                  {mergeGroup.filter(product => String(product.id) !== mergeTargetId).map(product => (
                    <option key={product.id} value={product.id}>{product.sku} — {product.name}</option>
                  ))}
                </select>
              </label>
              <p className="rounded border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-950">
                Official and Cash stock will be added to the kept product. Sales, production batches, and inventory history will be reassigned. The duplicate is archived, and future requests using its old ID will resolve to the kept product.
              </p>
              {mergeError && <p role="alert" className="rounded border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">{mergeError}</p>}
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                <button type="button" onClick={() => setMergeGroup(null)} disabled={isMerging} className="rounded border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={isMerging || mergeTargetId === mergeDuplicateId} className="rounded bg-amber-800 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
                  {isMerging ? 'Merging…' : 'Confirm Merge'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Master Price List Print Modal */}
      <PrintPriceListModal
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
      />
    </div>
  );
};
