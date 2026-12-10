import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useERP } from '../../context/ERPContext';
import { 
  Industry, 
  FloppyDisk, 
  ShieldCheck, 
  Search, 
  NavArrowDown, 
  Check, 
  Package, 
  Trash, 
  Plus, 
  Box, 
  ArrowRight, 
  CheckCircle, 
  Calendar, 
  WarningCircle,
  Bank,
  Coins,
  Network
} from 'iconoir-react';

export const ProductionView: React.FC = () => {
  const { 
    products, 
    productionBatches, 
    recordBatch, 
    deleteProductionBatch,
    addProduct,
    currentUser, 
    hasPermission,
    requestAdminAuth,
    systemScope,
    transferProduction,
    isBackendConnected
  } = useERP();

  const isOfficial = systemScope === 'official';
  const isCash = systemScope === 'cash';
  const isMerged = systemScope === 'merged';

  const [productId, setProductId] = useState<string>(() => products[0]?.id || '');
  const [productSearch, setProductSearch] = useState<string>('');
  const [isDropdownOpen, setIsDropdownOpen] = useState<boolean>(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [shift, setShift] = useState<string>('Morning Shift (06:00 - 14:00)');
  const [quantityKg, setQuantityKg] = useState<number>(500);
  const [supervisorName, setSupervisorName] = useState<string>(currentUser.name);
  const [remarks, setRemarks] = useState<string>('Quality inspection passed. Mold pressure & wall thickness verified.');
  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [transferFromChannel, setTransferFromChannel] = useState<'OFFICIAL' | 'CASH'>('OFFICIAL');
  const [transferQuantity, setTransferQuantity] = useState('');
  const [transferMessage, setTransferMessage] = useState('');
  const [isTransferring, setIsTransferring] = useState(false);
  const [isRecordingBatch, setIsRecordingBatch] = useState(false);

  // History Filter State
  const [historySearch, setHistorySearch] = useState<string>('');

  // Quick Add Product Modal State
  const [showAddProductModal, setShowAddProductModal] = useState<boolean>(false);
  const [newProdName, setNewProdName] = useState('');
  const [newProdSku, setNewProdSku] = useState('');
  const [newProdUnit, setNewProdUnit] = useState('pcs');
  const [newProdPrice, setNewProdPrice] = useState<number>(3500);
  const [newProdReorder, setNewProdReorder] = useState<number>(100);
  const [newProdLocation, setNewProdLocation] = useState('Finished Goods Bay A');

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Update selected product when product list changes
  useEffect(() => {
    if (!productId && products.length > 0) {
      setProductId(products[0].id);
    } else if (productId && !products.some(p => p.id === productId)) {
      setProductId(products[0]?.id || '');
    }
  }, [products, productId]);

  const selectedProduct = products.find((p) => p.id === productId);

  const handleSelectProduct = (prod: typeof products[0]) => {
    setProductId(prod.id);
    setIsDropdownOpen(false);
    setProductSearch('');
  };

  const filteredProducts = products.filter(
    (p) =>
      p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
      p.sku.toLowerCase().includes(productSearch.toLowerCase())
  );

  const latestTransferBatch = useMemo(() => productionBatches
    .filter(batch => String(batch.productId) === String(productId)
      && String(batch.channel).toUpperCase() === transferFromChannel
      && batch.quantityKg > 0)
    .sort((a, b) => b.date.localeCompare(a.date)
      || String(b.id).localeCompare(String(a.id), undefined, { numeric: true }))[0],
  [productionBatches, productId, transferFromChannel]);

  const transferToChannel = transferFromChannel === 'OFFICIAL' ? 'CASH' : 'OFFICIAL';
  const transferSourceStock = Number(transferFromChannel === 'OFFICIAL'
    ? selectedProduct?.official_stock
    : selectedProduct?.cash_stock) || 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasPermission('record_production')) {
      alert('Access Restricted: You do not have permission to record production batches.');
      return;
    }
    if (!productId) {
      alert('Please select a product or register a new product item first.');
      return;
    }
    if (quantityKg <= 0) {
      alert('Please enter a valid output quantity greater than 0.');
      return;
    }

    setIsRecordingBatch(true);
    try {
      const result = await recordBatch({
        productId,
        quantityKg,
        costPerUnitNaira: selectedProduct?.costPerUnit || 0,
        supervisorName: supervisorName.trim() || currentUser.name,
        remarks: remarks.trim() || `Production output produced during ${shift}`,
        date,
        channel: isCash ? 'CASH' : 'OFFICIAL'
      });

      alert(result === 'queued'
        ? `Production batch saved locally and queued for backend sync. +${quantityKg.toLocaleString()} ${selectedProduct?.unit || 'pcs'} added to ${selectedProduct?.name || 'product'} stock.`
        : `Production batch confirmed by the backend! +${quantityKg.toLocaleString()} ${selectedProduct?.unit || 'pcs'} added to ${selectedProduct?.name || 'product'} stock.`);
      setRemarks('Quality inspection passed. Verified wall thickness and color uniformity.');
    } catch (error) {
      alert(error instanceof Error ? `Production batch was not recorded: ${error.message}` : 'Production batch was not recorded.');
    } finally {
      setIsRecordingBatch(false);
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTransferMessage('');
    const quantity = Number(transferQuantity);

    if (!selectedProduct || !latestTransferBatch || !Number.isFinite(quantity) || quantity <= 0) {
      setTransferMessage('Select a product with a positive latest production batch and enter a valid quantity.');
      return;
    }
    if (quantity > latestTransferBatch.quantityKg || quantity > transferSourceStock) {
      setTransferMessage('Quantity exceeds the latest batch or available donor stock.');
      return;
    }

    setIsTransferring(true);
    try {
      await transferProduction({
        productId: selectedProduct.id,
        fromChannel: transferFromChannel,
        toChannel: transferToChannel,
        quantity,
      });
      setTransferQuantity('');
      setTransferMessage(`${quantity.toLocaleString()} ${selectedProduct.unit} moved from ${transferFromChannel} to ${transferToChannel}.`);
    } catch (error) {
      setTransferMessage(error instanceof Error ? error.message : 'Production transfer failed.');
    } finally {
      setIsTransferring(false);
    }
  };

  const handleCreateNewProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProdName.trim()) {
      alert('Product name is required.');
      return;
    }

    const autoSku = newProdSku.trim() || `NP-${Math.floor(1000 + Math.random() * 9000)}`;

    const created = addProduct({
      sku: autoSku,
      name: newProdName.trim(),
      category: 'General',
      unit: newProdUnit,
      unitPrice: Number(newProdPrice) || 0,
      costPerUnit: 0,
      stockQuantity: 0,
      reorderPoint: Number(newProdReorder) || 100,
      location: newProdLocation.trim() || 'Finished Goods Bay A'
    });

    setProductId(created.id);
    setShowAddProductModal(false);
    setNewProdName('');
    setNewProdSku('');
    alert(`New product "${created.name}" created and selected for production!`);
  };

  const currentStockBefore = selectedProduct?.stockQuantity || 0;
  const stockAfterBatch = currentStockBefore + quantityKg;

  // Summary Metrics for Today's Batches
  const todayBatches = useMemo(() => {
    return productionBatches.filter(b => b.date === date);
  }, [productionBatches, date]);

  const totalOutputToday = useMemo(() => {
    return todayBatches.reduce((sum, b) => sum + b.quantityKg, 0);
  }, [todayBatches]);

  // Filtered History Batches
  const filteredBatches = useMemo(() => {
    const search = historySearch.toLowerCase();
    return productionBatches.filter(b => {
      const matchSearch = (b.productName || '').toLowerCase().includes(search) ||
                          (b.batchNo || '').toLowerCase().includes(search) ||
                          (b.supervisorName || '').toLowerCase().includes(search);
      return matchSearch;
    });
  }, [productionBatches, historySearch]);

  return (
    <div className="space-y-5">
      {/* Header with Live Shift Metrics */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-3 border-b border-[#c5c6cd]">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-[#091426] flex items-center gap-2">
              <Industry className="w-6 h-6 text-sky-600" />
              Manufacturing Output & Production Log
            </h2>
          </div>
          <p className="text-xs text-[#45474c]">Record finished goods production runs and sync output directly to stock inventory</p>
        </div>

        <div className="flex items-center gap-3">
          <div className="bg-white border border-[#c5c6cd] px-3.5 py-1.5 rounded flex items-center gap-2 shadow-2xs">
            <Box className="w-4 h-4 text-sky-600" />
            <div className="text-left">
              <span className="text-[10px] text-slate-500 font-bold block uppercase leading-tight">Output Today ({date}):</span>
              <span className="text-xs font-mono-data font-black text-emerald-700">+{totalOutputToday.toLocaleString()} Pcs</span>
            </div>
          </div>

          <div className="bg-slate-50 border border-[#c5c6cd] px-3.5 py-1.5 rounded flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span className="text-xs text-[#091426] font-bold">In-Charge: {currentUser.name}</span>
          </div>
        </div>
      </div>

      {/* Main Grid Layout: Form on Left, History on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Form Panel: Log Production Batch */}
        {isMerged ? (
          <section className="lg:col-span-5 bg-white border border-[#c5c6cd] p-5 space-y-4 shadow-xs rounded">
            <div className="flex items-center gap-2 border-b border-[#c5c6cd] pb-2.5">
              <Network className="w-5 h-5 text-[#091426]" />
              <h2 className="text-sm font-bold text-[#091426] uppercase tracking-wider">Transfer Production Allocation</h2>
            </div>

            <form onSubmit={handleTransferSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-800 mb-1 uppercase tracking-wider text-[11px]">Product</label>
                <select
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  required
                  className="w-full border border-[#c5c6cd] p-2 text-xs rounded bg-white text-[#091426] font-bold"
                >
                  {products.map(product => (
                    <option key={product.id} value={product.id}>{product.name} ({product.sku})</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1 uppercase tracking-wider text-[11px]">Transfer From</label>
                  <select
                    value={transferFromChannel}
                    onChange={(e) => setTransferFromChannel(e.target.value as 'OFFICIAL' | 'CASH')}
                    className="w-full border border-[#c5c6cd] p-2 text-xs rounded bg-white text-[#091426] font-bold"
                  >
                    <option value="OFFICIAL">Official</option>
                    <option value="CASH">Cash</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1 uppercase tracking-wider text-[11px]">Transfer To</label>
                  <div className="w-full border border-[#c5c6cd] p-2 text-xs rounded bg-slate-50 text-[#091426] font-bold flex items-center gap-2">
                    <ArrowRight className="w-3.5 h-3.5 text-emerald-700" />
                    {transferToChannel === 'OFFICIAL' ? 'Official' : 'Cash'}
                  </div>
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-[#c5c6cd] rounded space-y-1.5">
                <div className="flex justify-between gap-3 text-[11px]">
                  <span className="text-[#45474c]">Latest donor batch:</span>
                  <span className="font-bold text-[#091426] text-right">{latestTransferBatch?.batchNo || 'None available'}</span>
                </div>
                <div className="flex justify-between gap-3 text-[11px]">
                  <span className="text-[#45474c]">Batch quantity / current stock:</span>
                  <span className="font-mono-data font-bold text-[#091426] text-right">
                    {Number(latestTransferBatch?.quantityKg || 0).toLocaleString()} / {transferSourceStock.toLocaleString()} {selectedProduct?.unit || ''}
                  </span>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1 uppercase tracking-wider text-[11px]">Quantity to Reallocate</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  max={Math.min(latestTransferBatch?.quantityKg || 0, transferSourceStock)}
                  value={transferQuantity}
                  onChange={(e) => setTransferQuantity(e.target.value)}
                  required
                  className="w-full border border-[#c5c6cd] p-2 text-xs rounded font-mono-data bg-white text-[#091426] font-bold"
                />
              </div>

              {!isBackendConnected && (
                <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">A live backend connection is required to transfer production.</p>
              )}
              {transferMessage && (
                <p role="status" className="text-sky-900 bg-sky-50 border border-sky-200 rounded p-2">{transferMessage}</p>
              )}
              <button
                type="submit"
                disabled={isTransferring || !isBackendConnected || !latestTransferBatch || !['admin', 'general_manager'].includes(currentUser.role)}
                className="w-full py-2.5 text-xs font-bold text-white flex items-center justify-center gap-2 rounded uppercase tracking-wider bg-[#091426] hover:bg-[#122442] disabled:bg-slate-400 disabled:cursor-not-allowed"
              >
                <ArrowRight className="w-4 h-4 text-emerald-400" />
                {isTransferring ? 'TRANSFERRING...' : 'REALLOCATE PRODUCTION'}
              </button>
            </form>
          </section>
        ) : (
        <section className="lg:col-span-5 bg-white border border-[#c5c6cd] p-5 space-y-4 shadow-xs rounded">
          <div className="flex items-center justify-between border-b border-[#c5c6cd] pb-2.5">
            <div className="flex items-center gap-2">
              <Industry className="w-5 h-5 text-[#091426]" />
              <h2 className="text-sm font-bold text-[#091426] uppercase tracking-wider">
                Log New Production Output
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowAddProductModal(true)}
              className="px-2.5 py-1 bg-sky-50 text-sky-800 border border-sky-300 hover:bg-sky-100 rounded text-xs font-bold flex items-center gap-1 transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-sky-600" />
              + New Product Item
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            {/* Date & Factory Shift */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-800 mb-1 uppercase tracking-wider text-[11px]">
                  Production Date *
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full border border-[#c5c6cd] p-2 text-xs rounded font-mono-data bg-white text-[#091426] font-bold focus:outline-none focus:border-[#091426]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1 uppercase tracking-wider text-[11px]">
                  Factory Shift *
                </label>
                <select
                  value={shift}
                  onChange={(e) => setShift(e.target.value)}
                  className="w-full border border-[#c5c6cd] p-2 text-xs rounded bg-white text-[#091426] font-bold focus:outline-none focus:border-[#091426]"
                >
                  <option value="Morning Shift (06:00 - 14:00)">Morning Shift (06:00 - 14:00)</option>
                  <option value="Afternoon Shift (14:00 - 22:00)">Afternoon Shift (14:00 - 22:00)</option>
                  <option value="Night Shift (22:00 - 06:00)">Night Shift (22:00 - 06:00)</option>
                </select>
              </div>
            </div>

            {/* Manufactured Product Item Selector */}
            <div className="relative" ref={dropdownRef}>
              <div className="flex justify-between items-center mb-1">
                <label className="block font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                  Manufactured Item *
                </label>
                <button
                  type="button"
                  onClick={() => setShowAddProductModal(true)}
                  className="text-[11px] text-sky-600 font-bold hover:underline"
                >
                  + Unlisted Item?
                </button>
              </div>
              
              {/* Trigger Button */}
              <button
                type="button"
                onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                className="w-full border border-[#c5c6cd] p-2.5 text-xs rounded bg-white text-[#0d1c2d] flex items-center justify-between gap-2 shadow-xs hover:border-[#091426] focus:outline-none focus:border-[#091426]"
              >
                <div className="flex items-center gap-2 truncate text-left">
                  <Package className="w-4 h-4 text-[#091426] flex-shrink-0" />
                  <span className="font-bold text-[#091426] truncate">
                    {selectedProduct ? `${selectedProduct.name} (${selectedProduct.sku})` : (
                      products.length === 0 ? 'No products registered. Click "+ New Product Item"' : 'Select manufactured item...'
                    )}
                  </span>
                </div>
                <NavArrowDown className={`w-4 h-4 text-slate-400 flex-shrink-0 transition-transform duration-200 ${isDropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              {/* Searchable Dropdown Overlay */}
              {isDropdownOpen && (
                <div className="absolute left-0 right-0 mt-1 bg-white border border-[#c5c6cd] rounded shadow-2xl z-40 p-2 space-y-2 max-h-72 flex flex-col">
                  <div className="flex items-center gap-1.5 border border-[#c5c6cd] rounded px-2 py-1.5 bg-slate-50">
                    <Search className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    <input
                      type="text"
                      autoFocus
                      placeholder="Search item name, SKU, or category..."
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      className="w-full text-xs bg-transparent focus:outline-none text-[#091426] font-semibold"
                    />
                    {productSearch && (
                      <button
                        type="button"
                        onClick={() => setProductSearch('')}
                        className="text-slate-400 hover:text-slate-600 text-xs px-1 font-bold"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  {/* Product Options List */}
                  <div className="overflow-y-auto flex-1 divide-y divide-slate-100 text-xs">
                    {filteredProducts.length === 0 ? (
                      <div className="p-3 text-center text-slate-400 italic">
                        {products.length === 0 ? 'No products in catalog. Click "+ New Product Item" above.' : 'No matching products found'}
                      </div>
                    ) : (
                      filteredProducts.map((prod) => {
                        const isSelected = prod.id === productId;
                        return (
                          <button
                            key={prod.id}
                            type="button"
                            onClick={() => handleSelectProduct(prod)}
                            className={`w-full text-left p-2.5 hover:bg-[#eef4ff] transition-colors flex items-center justify-between gap-2 ${
                              isSelected ? 'bg-[#eef4ff] font-bold text-[#091426]' : 'text-slate-700'
                            }`}
                          >
                            <div className="truncate">
                              <div className="font-bold text-[#091426] truncate">{prod.name}</div>
                              <div className="text-[10px] text-slate-500 font-mono-data flex items-center gap-2 mt-0.5">
                                <span>SKU: {prod.sku}</span>
                                <span>•</span>
                                <span className="uppercase">{prod.category}</span>
                                <span>•</span>
                                <span className={`font-bold ${prod.stockQuantity < 0 ? 'text-purple-700' : 'text-slate-700'}`}>
                                  Current Stock: {prod.stockQuantity} {prod.unit}
                                </span>
                              </div>
                            </div>
                            {isSelected && <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Produced Output Quantity */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                  Output Quantity ({selectedProduct?.unit || 'Pcs'}) *
                </label>
                <div className="flex items-center gap-1">
                  {[100, 250, 500, 1000].map((quickQty) => (
                    <button
                      key={quickQty}
                      type="button"
                      onClick={() => setQuantityKg(quickQty)}
                      className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${
                        quantityKg === quickQty 
                          ? 'bg-[#091426] text-white border-[#091426]' 
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                      }`}
                    >
                      +{quickQty}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="number"
                min="1"
                step="any"
                required
                value={quantityKg || ''}
                onChange={(e) => setQuantityKg(parseFloat(e.target.value) || 0)}
                placeholder="e.g. 500"
                className="w-full border border-[#c5c6cd] p-2.5 font-mono-data text-sm rounded bg-white text-[#091426] font-black focus:outline-none focus:border-[#091426]"
              />
            </div>

            {/* Supervisor / Shift In-Charge Name */}
            <div>
              <label className="block font-bold text-slate-800 mb-1 uppercase tracking-wider text-[11px]">
                Supervisor / Shift In-Charge *
              </label>
              <input
                type="text"
                required
                value={supervisorName}
                onChange={(e) => setSupervisorName(e.target.value)}
                placeholder="Supervisor Name"
                className="w-full border border-[#c5c6cd] p-2 text-xs rounded bg-white text-[#091426] font-semibold focus:outline-none focus:border-[#091426]"
              />
            </div>

            {/* Shift Notes & Quality Remarks */}
            <div>
              <label className="block font-bold text-slate-800 mb-1 uppercase tracking-wider text-[11px]">
                Shift Notes & Quality Inspection Remarks
              </label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Notes on injection pressure, mold temperature, handle strength, polymer batch quality..."
                className="w-full border border-[#c5c6cd] p-2 text-xs rounded bg-white text-[#091426] font-medium focus:outline-none focus:border-[#091426]"
              />
            </div>

            {/* Live Stock Impact Summary Card (No Cost Display) */}
            {selectedProduct && (
              <div className="p-3 bg-slate-50 border border-[#c5c6cd] rounded space-y-2">
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-[#45474c] font-bold">Selected Item:</span>
                  <span className="font-bold text-[#091426]">{selectedProduct.name}</span>
                </div>

                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-[#45474c]">Warehouse Stock Before:</span>
                  <span className="font-mono-data font-bold text-[#091426]">
                    {currentStockBefore < 0 ? (
                      <span className="text-purple-700">-{Math.abs(currentStockBefore)} (Deficit)</span>
                    ) : (
                      `${currentStockBefore.toLocaleString()} ${selectedProduct.unit}`
                    )}
                  </span>
                </div>

                <div className="flex justify-between items-center text-[11px] text-emerald-800 font-bold">
                  <span>+ New Output Added:</span>
                  <span className="font-mono-data font-black">+{quantityKg.toLocaleString()} {selectedProduct.unit}</span>
                </div>

                <div className="flex justify-between items-center text-xs pt-1.5 border-t border-slate-200">
                  <span className="font-bold text-[#091426]">Available Stock After Batch:</span>
                  <span className="font-mono-data font-black text-emerald-700 text-sm">
                    {stockAfterBatch < 0 ? (
                      <span className="text-purple-700">-{Math.abs(stockAfterBatch)} (Deficit)</span>
                    ) : (
                      `${stockAfterBatch.toLocaleString()} ${selectedProduct.unit}`
                    )}
                  </span>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={!hasPermission('record_production') || isRecordingBatch}
              className={`w-full py-2.5 text-xs font-bold text-white flex items-center justify-center gap-2 rounded uppercase tracking-wider shadow-sm transition-all ${
                hasPermission('record_production') && !isRecordingBatch
                  ? 'bg-[#091426] hover:bg-[#122442] cursor-pointer'
                  : 'bg-slate-400 cursor-not-allowed'
              }`}
            >
              <FloppyDisk className="w-4 h-4 text-emerald-400" />
              {isRecordingBatch ? 'SAVING BATCH...' : 'LOG BATCH OUTPUT TO INVENTORY'}
            </button>
          </form>
        </section>
        )}

        {/* Right History & Ledger Panel (No Production Line Column) */}
        <section className="lg:col-span-7 bg-white border border-[#c5c6cd] rounded shadow-xs overflow-hidden space-y-0">
          {/* Panel Top Header with Search */}
          <div className="bg-slate-50 p-3.5 border-b border-[#c5c6cd] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Box className="w-4 h-4 text-sky-700" />
              <h3 className="font-bold text-xs text-[#091426] uppercase tracking-wider">
                Molding & Manufacturing Batches Log
              </h3>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 border border-[#c5c6cd] px-2.5 py-1 rounded bg-white w-48 sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                <input
                  type="text"
                  placeholder="Search by product, batch #, supervisor..."
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  className="w-full text-xs bg-transparent focus:outline-none text-[#091426]"
                />
                {historySearch && (
                  <button onClick={() => setHistorySearch('')} className="text-slate-400 hover:text-slate-600 text-xs font-bold">
                    ✕
                  </button>
                )}
              </div>

              <span className="text-[11px] font-mono-data font-bold text-[#45474c] bg-white border border-[#c5c6cd] px-2 py-1 rounded">
                {filteredBatches.length} Records
              </span>
            </div>
          </div>

          {/* Batches Table (Production Line column removed) */}
          <div className="overflow-x-auto max-h-[580px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-100 border-b border-[#c5c6cd] font-bold text-[#45474c] text-[11px] uppercase sticky top-0">
                <tr>
                  <th className="p-2.5">Date & Time</th>
                  <th className="p-2.5">Batch #</th>
                  <th className="p-2.5">Product Item</th>
                  {isMerged && <th className="p-2.5">System</th>}
                  <th className="p-2.5 text-right">Output Quantity</th>
                  <th className="p-2.5">Supervisor</th>
                  <th className="p-2.5 text-center">Status</th>
                  <th className="p-2.5 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#c5c6cd]/50 font-mono-data text-xs">
                {filteredBatches.length === 0 ? (
                  <tr>
                    <td colSpan={isMerged ? 8 : 7} className="p-8 text-center text-slate-400 font-sans italic">
                      No production batches recorded yet. Use the form on the left to log output.
                    </td>
                  </tr>
                ) : (
                  filteredBatches.map((batch) => (
                    <tr key={batch.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-2.5 text-[#45474c]">{batch.date} {batch.time}</td>
                      <td className="p-2.5 font-bold text-sky-800">{batch.batchNo}</td>
                      <td className="p-2.5 font-sans font-bold text-[#091426]">{batch.productName}</td>
                      {isMerged && (
                        <td className="p-2.5 text-center font-sans">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${batch.channel === 'CASH' ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-sky-50 text-sky-800 border-sky-200'}`}>
                            {batch.channel === 'CASH' ? 'CASH' : 'OFFICIAL'}
                          </span>
                        </td>
                      )}
                      <td className="p-2.5 text-right font-black text-emerald-700 text-xs">
                        +{Number(batch.quantityKg || 0).toLocaleString()}
                      </td>
                      <td className="p-2.5 font-sans text-[#45474c]">{batch.supervisorName}</td>
                      <td className="p-2.5 text-center font-sans">
                        <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded border border-emerald-300">
                          {batch.status}
                        </span>
                      </td>
                      <td className="p-2.5 text-center">
                        <button
                          onClick={() => {
                            requestAdminAuth({
                              title: 'Delete Production Batch',
                              description: `Batch #${batch.batchNo} - ${batch.productName} (+${batch.quantityKg} pcs)`,
                              warning: 'Deleting this production batch will deduct the produced units from inventory to prevent stock inflation.',
                              onConfirm: () => deleteProductionBatch(batch.id)
                            });
                          }}
                          className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                          title="Delete Batch Record (Admin PIN Required)"
                        >
                          <Trash className="w-3.5 h-3.5 mx-auto" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Modal: Quick Register New Product (No Cost Fields Required) */}
      {showAddProductModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-[#c5c6cd] rounded-lg shadow-2xl max-w-md w-full p-5 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <h3 className="font-bold text-sm text-[#091426] flex items-center gap-1.5">
                <Package className="w-4 h-4 text-sky-600" />
                Register New Manufacturing Product
              </h3>
              <button 
                onClick={() => setShowAddProductModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateNewProduct} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-800 mb-1 uppercase tracking-wider text-[11px]">
                  Product Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 20 Litre Heavy Duty Industrial Bucket"
                  value={newProdName}
                  onChange={(e) => setNewProdName(e.target.value)}
                  className="w-full border border-[#c5c6cd] p-2 text-xs rounded font-semibold bg-white text-[#091426] focus:outline-none focus:border-[#091426]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1 uppercase tracking-wider text-[11px]">
                    SKU / Code
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. NP-BKT-020"
                    value={newProdSku}
                    onChange={(e) => setNewProdSku(e.target.value)}
                    className="w-full border border-[#c5c6cd] p-2 text-xs font-mono-data uppercase rounded bg-white text-[#091426] focus:outline-none focus:border-[#091426]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1 uppercase tracking-wider text-[11px]">
                    Unit Measure
                  </label>
                  <input
                    type="text"
                    value={newProdUnit}
                    onChange={(e) => setNewProdUnit(e.target.value)}
                    placeholder="pcs / doz / ctn"
                    className="w-full border border-[#c5c6cd] p-2 text-xs rounded bg-white text-[#091426]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1 uppercase tracking-wider text-[11px]">
                  Reorder Alert Level
                </label>
                <input
                  type="number"
                  value={newProdReorder}
                  onChange={(e) => setNewProdReorder(parseFloat(e.target.value) || 100)}
                  placeholder="100"
                  className="w-full border border-[#c5c6cd] p-2 text-xs font-mono-data rounded bg-white text-[#091426]"
                />
                <p className="text-[10px] text-slate-500 mt-1">Selling price fluctuates and is determined at sales dispatch.</p>
              </div>



              <div className="pt-3 border-t flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddProductModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-bold rounded hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#091426] text-white text-xs font-bold rounded hover:opacity-90 flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-400" />
                  Save & Select For Production
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
