import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

interface InventoryItem {
  id: string;
  name: string;
  category: string;
  condition: string;
  cost: number;
  price: number;
  stock: number;
  serial_number?: string;
  created_at?: string;
}

interface SupplierOption {
  id: string;
  name: string;
  nit?: string;
}

interface PurchaseDraftLine {
  tempId: string;
  itemName: string;
  category: string;
  condition: string;
  quantity: number;
  unitCost: number;
  salePrice: number;
  serialNumber: string;
  isNewProduct: boolean;
}

interface PurchaseNoteItem {
  name: string;
  category: string;
  condition: string;
  quantity: number;
  unitCost: number;
  salePrice: number;
  subtotal: number;
  serialNumber?: string;
}

interface PurchaseNote {
  id: string;
  noteNumber: string;
  createdAt: string;
  supplier: string;
  paymentStatus: 'Pagado' | 'Crédito Pendiente';
  amountPaid: number;
  totalCost: number;
  pendingBalance: number;
  notes?: string;
  items: PurchaseNoteItem[];
}

interface CompanyConfig {
  companyName: string;
  nit: string;
  address: string;
  phone: string;
  logoUrl: string;
}

const LOCAL_PURCHASE_NOTES_KEY = 'reutilizanet_purchase_notes_v1';
const LOCAL_SUPPLIERS_KEY = 'reutilizanet_suppliers_v1';
const BASE_CATEGORIES = [
  'Laptops',
  'PCs de Escritorio',
  'Monitores',
  'Componentes',
  'Periféricos',
  'Servicios'
];

export default function Inventory() {
  const navigate = useNavigate();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [suppliersList, setSuppliersList] = useState<SupplierOption[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  const [loading, setLoading] = useState(true);
  const [statusBanner, setStatusBanner] = useState('');
  const [errorBanner, setErrorBanner] = useState('');

  // Modal de edición directa de producto/servicio en catálogo
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [editItemName, setEditItemName] = useState('');
  const [editItemCategory, setEditItemCategory] = useState('Laptops');
  const [editItemCondition, setEditItemCondition] = useState('Medio uso');
  const [editItemCost, setEditItemCost] = useState('0');
  const [editItemPrice, setEditItemPrice] = useState('0');
  const [editItemStock, setEditItemStock] = useState('0');
  const [editItemSerial, setEditItemSerial] = useState('');
  const [savingItemEdit, setSavingItemEdit] = useState(false);

  // Corrección de nota de compra existente
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [originalNoteBeforeEdit, setOriginalNoteBeforeEdit] = useState<PurchaseNote | null>(null);

  const [noteNumber, setNoteNumber] = useState('NC-0001');
  const [supplier, setSupplier] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<'Pagado' | 'Crédito Pendiente'>('Pagado');
  const [amountPaidInput, setAmountPaidInput] = useState('');
  const [noteObservations, setNoteObservations] = useState('');

  const [selectedExistingId, setSelectedExistingId] = useState('');
  const [lineName, setLineName] = useState('');
  const [lineCategory, setLineCategory] = useState('Laptops');
  const [lineCondition, setLineCondition] = useState('Medio uso');
  const [lineQty, setLineQty] = useState('1');
  const [lineCost, setLineCost] = useState('');
  const [linePrice, setLinePrice] = useState('');
  const [lineSerial, setLineSerial] = useState('');

  const [draftLines, setDraftLines] = useState<PurchaseDraftLine[]>([]);
  const [savingNote, setSavingNote] = useState(false);

  const [purchaseNotes, setPurchaseNotes] = useState<PurchaseNote[]>([]);
  const [noteSearch, setNoteSearch] = useState('');
  const [activePurchaseNote, setActivePurchaseNote] = useState<PurchaseNote | null>(null);
  const [showHistoryModal, setShowHistoryModal] = useState(false);

  const [companyConfig, setCompanyConfig] = useState<CompanyConfig>({
    companyName: 'ReutilizaNet',
    nit: '',
    address: 'La Paz - Bolivia',
    phone: '',
    logoUrl: ''
  });

  useEffect(() => {
    loadInitialData();
  }, []);

  const computeNextNoteNumber = (notesList: PurchaseNote[]): string => {
    let maxNum = 0;
    notesList.forEach(n => {
      const candidate = String(n.noteNumber || n.id || '');
      const match = candidate.match(/(\d+)/g);
      if (match && match.length > 0) {
        const lastDigits = parseInt(match[match.length - 1], 10);
        if (!isNaN(lastDigits) && lastDigits < 1000000 && lastDigits > maxNum) {
          maxNum = lastDigits;
        }
      }
    });
    const next = maxNum + 1;
    return `NC-${String(next).padStart(4, '0')}`;
  };

  const loadLocalNotes = (): PurchaseNote[] => {
    try {
      const raw = localStorage.getItem(LOCAL_PURCHASE_NOTES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.map((n: any, idx: number) => ({
        ...n,
        noteNumber: n.noteNumber || n.id || `NC-${String(parsed.length - idx).padStart(4, '0')}`
      }));
    } catch {
      return [];
    }
  };

  const saveLocalNotes = (notes: PurchaseNote[]) => {
    try {
      localStorage.setItem(LOCAL_PURCHASE_NOTES_KEY, JSON.stringify(notes));
    } catch {
      // Ignorar error de almacenamiento
    }
  };

  const loadLocalSuppliers = (): SupplierOption[] => {
    try {
      const raw = localStorage.getItem(LOCAL_SUPPLIERS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const loadInitialData = async () => {
    setLoading(true);
    setErrorBanner('');
    try {
      const [invRes, settingsRes, purRes, supRes] = await Promise.all([
        supabase.from('inventory').select('*').order('name', { ascending: true }),
        supabase.from('company_settings').select('*').eq('id', 1).maybeSingle(),
        supabase.from('purchases').select('*').order('created_at', { ascending: false }),
        supabase.from('suppliers').select('id, name, nit').order('name', { ascending: true })
      ]);

      if (!invRes.error && Array.isArray(invRes.data)) {
        setItems(invRes.data);
      } else if (invRes.error) {
        setErrorBanner(`Error cargando inventario: ${invRes.error.message}`);
      }

      const localSups = loadLocalSuppliers();
      if (!supRes.error && Array.isArray(supRes.data)) {
        const mergedSups = [...supRes.data];
        localSups.forEach(ls => {
          if (!mergedSups.some(s => s.name.trim().toLowerCase() === ls.name.trim().toLowerCase())) {
            mergedSups.push(ls);
          }
        });
        mergedSups.sort((a, b) => a.name.localeCompare(b.name));
        setSuppliersList(mergedSups);
      } else {
        setSuppliersList(localSups);
      }

      if (!settingsRes.error && settingsRes.data) {
        const s: any = settingsRes.data;
        setCompanyConfig({
          companyName: s.company_name || 'ReutilizaNet',
          nit: s.nit || '',
          address: s.address || 'La Paz - Bolivia',
          phone: s.phone || '',
          logoUrl: s.logo_url || ''
        });
      }

      const localNotes = loadLocalNotes();
      if (!purRes.error && Array.isArray(purRes.data) && purRes.data.length > 0) {
        const groupedMap = new Map<string, PurchaseNote>();

        purRes.data.forEach((row: any, idx: number) => {
          const noteRef = String(row.note_id || row.purchase_note_id || row.id || `row-${idx}`);
          const displayNum = String(row.note_number || row.note_id || noteRef);
          const qty = Number(row.quantity || 1) || 1;
          const unitCost = Number(row.unit_cost || 0) || 0;
          const totalCost = Number(row.total_cost ?? qty * unitCost) || 0;
          const paid =
            typeof row.amount_paid === 'number' && !isNaN(row.amount_paid)
              ? Number(row.amount_paid)
              : row.payment_status === 'Crédito Pendiente'
              ? 0
              : totalCost;
          const pending = Math.max(0, Number((totalCost - paid).toFixed(2)));

          const lineItem: PurchaseNoteItem = {
            name: row.item_name || row.product_name || 'Producto',
            category: row.category || 'General',
            condition: row.condition || 'Medio uso',
            quantity: qty,
            unitCost,
            salePrice: Number(row.sale_price ?? row.price ?? 0) || 0,
            subtotal: totalCost,
            serialNumber: row.serial_number || ''
          };

          const existing = groupedMap.get(noteRef);
          if (!existing) {
            groupedMap.set(noteRef, {
              id: noteRef,
              noteNumber: displayNum,
              createdAt: row.created_at || new Date().toISOString(),
              supplier: row.supplier || 'Proveedor General',
              paymentStatus: pending > 0.009 ? 'Crédito Pendiente' : 'Pagado',
              amountPaid: paid,
              totalCost,
              pendingBalance: pending,
              notes: row.notes || '',
              items: [lineItem]
            });
          } else {
            existing.items.push(lineItem);
            existing.totalCost = Number((existing.totalCost + totalCost).toFixed(2));
            existing.amountPaid = Number((existing.amountPaid + paid).toFixed(2));
            existing.pendingBalance = Math.max(
              0,
              Number((existing.totalCost - existing.amountPaid).toFixed(2))
            );
            if (existing.pendingBalance > 0.009) {
              existing.paymentStatus = 'Crédito Pendiente';
            }
          }
        });

        const merged = Array.from(groupedMap.values());
        localNotes.forEach(ln => {
          if (!merged.some(m => m.id === ln.id)) {
            merged.unshift(ln);
          }
        });
        setPurchaseNotes(merged);
        setNoteNumber(computeNextNoteNumber(merged));
      } else {
        setPurchaseNotes(localNotes);
        setNoteNumber(computeNextNoteNumber(localNotes));
      }
    } finally {
      setLoading(false);
    }
  };

  // --- Edición directa y ajuste rápido de stock en catálogo ---
  const openEditInventoryModal = (prod: InventoryItem) => {
    setEditingItem(prod);
    setEditItemName(prod.name || '');
    setEditItemCategory(prod.category || 'Laptops');
    setEditItemCondition(prod.condition || (prod.category === 'Servicios' ? 'Servicio' : 'Medio uso'));
    setEditItemCost(String(prod.cost ?? 0));
    setEditItemPrice(String(prod.price ?? 0));
    setEditItemStock(String(prod.stock ?? 0));
    setEditItemSerial(prod.serial_number || '');
  };

  const handleSaveInventoryItemEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    const cleanName = editItemName.trim();
    if (!cleanName) {
      alert('El nombre del producto o servicio es obligatorio.');
      return;
    }

    const isService = editItemCategory === 'Servicios';
    const nextCost = Math.max(0, Number(editItemCost) || 0);
    const nextPrice = Math.max(0, Number(editItemPrice) || 0);
    const nextStock = isService ? 0 : Math.max(0, Math.floor(Number(editItemStock) || 0));

    setSavingItemEdit(true);
    setErrorBanner('');
    setStatusBanner('');

    try {
      const payload: any = {
        name: cleanName,
        category: editItemCategory,
        condition: isService ? 'Servicio' : editItemCondition,
        cost: nextCost,
        price: nextPrice,
        stock: nextStock,
        serial_number: isService ? null : editItemSerial.trim() || null
      };

      const { data, error } = await supabase
        .from('inventory')
        .update(payload)
        .eq('id', editingItem.id)
        .select()
        .maybeSingle();

      if (error) {
        setErrorBanner(`No se pudo actualizar en Supabase: ${error.message}`);
        return;
      }

      const updatedRow: InventoryItem = data
        ? { ...editingItem, ...data }
        : {
            ...editingItem,
            ...payload,
            serial_number: payload.serial_number || undefined
          };

      setItems(prev => prev.map(i => (i.id === editingItem.id ? updatedRow : i)));
      setStatusBanner(`"${cleanName}" actualizado correctamente en inventario.`);
      setEditingItem(null);
    } finally {
      setSavingItemEdit(false);
    }
  };

  const handleQuickStockDelta = async (prod: InventoryItem, delta: number) => {
    if (prod.category === 'Servicios') return;
    const nextStock = Math.max(0, Number(prod.stock || 0) + delta);
    setErrorBanner('');
    setStatusBanner('');

    const { data, error } = await supabase
      .from('inventory')
      .update({ stock: nextStock })
      .eq('id', prod.id)
      .select()
      .maybeSingle();

    if (error) {
      setErrorBanner(`Error ajustando stock de "${prod.name}": ${error.message}`);
      return;
    }

    const updatedRow = data ? { ...prod, ...data, stock: nextStock } : { ...prod, stock: nextStock };
    setItems(prev => prev.map(i => (i.id === prod.id ? updatedRow : i)));
    setStatusBanner(`Stock de "${prod.name}" actualizado a ${nextStock}.`);
  };

  const handleSelectExistingProduct = (productId: string) => {
    setSelectedExistingId(productId);
    if (!productId) {
      setLineName('');
      setLineCost('');
      setLinePrice('');
      setLineSerial('');
      return;
    }
    const found = items.find(i => String(i.id) === String(productId));
    if (found) {
      setLineName(found.name);
      setLineCategory(found.category || 'Laptops');
      setLineCondition(found.condition || (found.category === 'Servicios' ? 'Servicio' : 'Medio uso'));
      setLineCost(String(found.cost ?? ''));
      setLinePrice(String(found.price ?? ''));
      setLineSerial(found.serial_number || '');
    }
  };

  const handleLineCategoryChange = (nextCategory: string) => {
    setLineCategory(nextCategory);
    if (nextCategory === 'Servicios') {
      setLineCondition('Servicio');
      setLineSerial('');
    } else if (lineCondition === 'Servicio') {
      setLineCondition('Medio uso');
    }
  };

  const handleAddLineToNote = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = lineName.trim();
    const qty = Math.max(1, Number(lineQty) || 0);
    const cost = Number(lineCost) || 0;
    const price = Number(linePrice) || 0;

    if (!cleanName) {
      alert('Escribe o selecciona el nombre del producto o servicio.');
      return;
    }
    if (qty <= 0) {
      alert('La cantidad debe ser mayor a 0.');
      return;
    }
    if (cost < 0) {
      alert('El costo unitario no puede ser negativo.');
      return;
    }

    const existsInCatalog = items.some(
      i => i.name.trim().toLowerCase() === cleanName.toLowerCase()
    );

    const newLine: PurchaseDraftLine = {
      tempId: `line-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      itemName: cleanName,
      category: lineCategory,
      condition: lineCategory === 'Servicios' ? 'Servicio' : lineCondition,
      quantity: qty,
      unitCost: cost,
      salePrice: price,
      serialNumber: lineCategory === 'Servicios' ? '' : lineSerial.trim(),
      isNewProduct: !existsInCatalog
    };

    setDraftLines(prev => [...prev, newLine]);
    setSelectedExistingId('');
    setLineName('');
    setLineQty('1');
    setLineCost('');
    setLinePrice('');
    setLineSerial('');
  };

  const handleRemoveDraftLine = (tempId: string) => {
    setDraftLines(prev => prev.filter(l => l.tempId !== tempId));
  };

  const cancelEditingNote = (notesReference: PurchaseNote[] = purchaseNotes) => {
    setEditingNoteId(null);
    setOriginalNoteBeforeEdit(null);
    setNoteNumber(computeNextNoteNumber(notesReference));
    setSupplier('');
    setPaymentStatus('Pagado');
    setAmountPaidInput('');
    setNoteObservations('');
    setDraftLines([]);
  };

  const startEditingNote = (note: PurchaseNote) => {
    setShowHistoryModal(false);
    setActivePurchaseNote(null);
    setEditingNoteId(note.id);
    setOriginalNoteBeforeEdit(note);
    setNoteNumber(note.noteNumber || note.id);
    setSupplier(note.supplier || '');
    setPaymentStatus(note.paymentStatus || 'Pagado');
    setAmountPaidInput(String(note.amountPaid ?? ''));
    setNoteObservations(note.notes || '');
    setDraftLines(
      note.items.map((it, idx) => ({
        tempId: `edit-${note.id}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        itemName: it.name,
        category: it.category || 'Laptops',
        condition: it.condition || (it.category === 'Servicios' ? 'Servicio' : 'Medio uso'),
        quantity: Number(it.quantity) || 1,
        unitCost: Number(it.unitCost) || 0,
        salePrice: Number(it.salePrice) || 0,
        serialNumber: it.serialNumber || '',
        isNewProduct: !items.some(
          prod => prod.name.trim().toLowerCase() === it.name.trim().toLowerCase()
        )
      }))
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const adjustInventoryStockByDelta = async (
    currentList: InventoryItem[],
    productName: string,
    deltaQty: number,
    fallbackMeta?: {
      category?: string;
      condition?: string;
      cost?: number;
      price?: number;
      serialNumber?: string;
    }
  ): Promise<InventoryItem[]> => {
    const isService = fallbackMeta?.category === 'Servicios';
    const cleanLower = productName.trim().toLowerCase();
    const matchIndex = currentList.findIndex(
      i => i.name.trim().toLowerCase() === cleanLower
    );

    if (matchIndex >= 0) {
      const existingProd = currentList[matchIndex];
      const itemIsService = existingProd.category === 'Servicios' || isService;
      const nextStock = itemIsService
        ? 0
        : Math.max(0, Number(existingProd.stock || 0) + deltaQty);
      const nextCost =
        fallbackMeta?.cost && fallbackMeta.cost > 0
          ? fallbackMeta.cost
          : Number(existingProd.cost || 0);
      const nextPrice =
        fallbackMeta?.price && fallbackMeta.price > 0
          ? fallbackMeta.price
          : Number(existingProd.price || 0);
      const nextSerial = itemIsService
        ? undefined
        : fallbackMeta?.serialNumber || existingProd.serial_number;

      const updateFields: any = {
        stock: nextStock,
        cost: nextCost,
        price: nextPrice,
        category: fallbackMeta?.category || existingProd.category
      };
      if (nextSerial) {
        updateFields.serial_number = nextSerial;
      }

      const { data: updData, error } = await supabase
        .from('inventory')
        .update(updateFields)
        .eq('id', existingProd.id)
        .select()
        .maybeSingle();

      if (error) {
        setErrorBanner(`Error actualizando "${productName}": ${error.message}`);
      }

      const updatedList = [...currentList];
      updatedList[matchIndex] = updData
        ? { ...existingProd, ...updData, stock: nextStock }
        : { ...existingProd, ...updateFields, stock: nextStock };
      return updatedList;
    }

    if (deltaQty > 0 || isService) {
      const insertPayload: any = {
        name: productName.trim(),
        category: fallbackMeta?.category || 'Laptops',
        condition: isService ? 'Servicio' : fallbackMeta?.condition || 'Medio uso',
        cost: fallbackMeta?.cost || 0,
        price:
          fallbackMeta?.price && fallbackMeta.price > 0
            ? fallbackMeta.price
            : Number(((fallbackMeta?.cost || 0) * 1.25).toFixed(2)),
        stock: isService ? 0 : deltaQty
      };
      if (!isService && fallbackMeta?.serialNumber) {
        insertPayload.serial_number = fallbackMeta.serialNumber;
      }

      const { data: insData, error } = await supabase
        .from('inventory')
        .insert([insertPayload])
        .select()
        .maybeSingle();

      if (error) {
        setErrorBanner(`Error creando "${productName}": ${error.message}`);
      }

      return [
        ...currentList,
        insData || {
          id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          ...insertPayload,
          created_at: new Date().toISOString()
        }
      ];
    }

    return currentList;
  };

  const deletePurchaseRowsInSupabase = async (note: PurchaseNote) => {
    await supabase.from('purchases').delete().eq('id', note.id);
    if (note.noteNumber) {
      await supabase.from('purchases').delete().eq('note_id', note.noteNumber);
      await supabase.from('purchases').delete().eq('note_number', note.noteNumber);
    }
  };

  const handleDeletePurchaseNote = async (note: PurchaseNote, revertStock = true) => {
    const labelNum = note.noteNumber || note.id;
    const stockItemsCount = note.items
      .filter(i => i.category !== 'Servicios')
      .reduce((acc, i) => acc + i.quantity, 0);

    const confirmMsg =
      revertStock && stockItemsCount > 0
        ? `¿Eliminar la nota de compra N° ${labelNum} y descontar ${stockItemsCount} unidad(es) del inventario?`
        : `¿Eliminar la nota de compra N° ${labelNum} SIN modificar el stock actual del inventario?`;

    if (!window.confirm(confirmMsg)) return;

    setSavingNote(true);
    setStatusBanner('');
    setErrorBanner('');
    try {
      let updatedItems = [...items];
      if (revertStock) {
        for (const it of note.items) {
          if (it.category !== 'Servicios') {
            updatedItems = await adjustInventoryStockByDelta(
              updatedItems,
              it.name,
              -Math.abs(Number(it.quantity) || 0),
              { category: it.category }
            );
          }
        }
        setItems(updatedItems);
      }

      await deletePurchaseRowsInSupabase(note);

      const remainingNotes = purchaseNotes.filter(n => n.id !== note.id);
      setPurchaseNotes(remainingNotes);
      saveLocalNotes(remainingNotes);

      if (activePurchaseNote?.id === note.id) {
        setActivePurchaseNote(null);
      }
      if (editingNoteId === note.id) {
        cancelEditingNote(remainingNotes);
      } else if (!editingNoteId) {
        setNoteNumber(computeNextNoteNumber(remainingNotes));
      }

      setStatusBanner(
        revertStock && stockItemsCount > 0
          ? `Nota de compra N° ${labelNum} eliminada y stock ajustado en inventario.`
          : `Nota de compra N° ${labelNum} eliminada.`
      );
    } finally {
      setSavingNote(false);
    }
  };

  const draftTotal = draftLines.reduce(
    (sum, l) => sum + Number(l.quantity) * Number(l.unitCost),
    0
  );

  const computedPaidAmount = (() => {
    if (paymentStatus === 'Crédito Pendiente') {
      const parsed = Number(amountPaidInput);
      return isNaN(parsed) ? 0 : Math.min(draftTotal, Math.max(0, parsed));
    }
    return draftTotal;
  })();

  const computedPendingAmount = Math.max(
    0,
    Number((draftTotal - computedPaidAmount).toFixed(2))
  );

  const handleSavePurchaseNote = async () => {
    if (draftLines.length === 0) {
      alert('Agrega al menos un producto o servicio a la nota de compra.');
      return;
    }

    const cleanNoteNum = noteNumber.trim() || computeNextNoteNumber(purchaseNotes);
    const duplicateExists = purchaseNotes.some(
      n =>
        n.id !== editingNoteId &&
        String(n.noteNumber || n.id).trim().toLowerCase() === cleanNoteNum.toLowerCase()
    );
    if (duplicateExists) {
      alert(`Ya existe una nota de compra registrada con el número "${cleanNoteNum}". Usa otro número.`);
      return;
    }

    setSavingNote(true);
    setStatusBanner('');
    setErrorBanner('');
    const isEditing = Boolean(editingNoteId);
    const noteId = editingNoteId || cleanNoteNum;
    const nowIso =
      isEditing && originalNoteBeforeEdit?.createdAt
        ? originalNoteBeforeEdit.createdAt
        : new Date().toISOString();
    const cleanSupplier = supplier.trim() || 'Proveedor General';
    const createdProductNames: string[] = [];

    try {
      let updatedItemsList = [...items];

      if (isEditing && originalNoteBeforeEdit) {
        for (const oldItem of originalNoteBeforeEdit.items) {
          if (oldItem.category !== 'Servicios') {
            updatedItemsList = await adjustInventoryStockByDelta(
              updatedItemsList,
              oldItem.name,
              -Math.abs(Number(oldItem.quantity) || 0),
              { category: oldItem.category }
            );
          }
        }
        await deletePurchaseRowsInSupabase(originalNoteBeforeEdit);
      }

      for (const line of draftLines) {
        const hadInCatalog = updatedItemsList.some(
          i => i.name.trim().toLowerCase() === line.itemName.trim().toLowerCase()
        );

        updatedItemsList = await adjustInventoryStockByDelta(
          updatedItemsList,
          line.itemName,
          line.category === 'Servicios' ? 0 : Number(line.quantity),
          {
            category: line.category,
            condition: line.category === 'Servicios' ? 'Servicio' : line.condition,
            cost: line.unitCost,
            price: line.salePrice,
            serialNumber: line.serialNumber
          }
        );

        if (!hadInCatalog) {
          createdProductNames.push(line.itemName);
        }

        const lineSubtotal = Number((line.quantity * line.unitCost).toFixed(2));
        const linePaidShare =
          draftTotal > 0
            ? Number(((lineSubtotal / draftTotal) * computedPaidAmount).toFixed(2))
            : lineSubtotal;

        await supabase.from('purchases').insert([
          {
            item_name: line.itemName,
            category: line.category,
            condition: line.category === 'Servicios' ? 'Servicio' : line.condition,
            supplier: cleanSupplier,
            quantity: line.quantity,
            unit_cost: line.unitCost,
            price: line.salePrice,
            total_cost: lineSubtotal,
            amount_paid: linePaidShare,
            payment_status: paymentStatus,
            serial_number: line.category === 'Servicios' ? null : line.serialNumber || null,
            notes: [`Nota N° ${cleanNoteNum}`, noteObservations.trim()]
              .filter(Boolean)
              .join(' — '),
            created_at: nowIso
          }
        ]);
      }

      setItems(updatedItemsList);

      const savedNote: PurchaseNote = {
        id: noteId,
        noteNumber: cleanNoteNum,
        createdAt: nowIso,
        supplier: cleanSupplier,
        paymentStatus,
        amountPaid: computedPaidAmount,
        totalCost: Number(draftTotal.toFixed(2)),
        pendingBalance: computedPendingAmount,
        notes: noteObservations.trim(),
        items: draftLines.map(l => ({
          name: l.itemName,
          category: l.category,
          condition: l.category === 'Servicios' ? 'Servicio' : l.condition,
          quantity: l.quantity,
          unitCost: l.unitCost,
          salePrice: l.salePrice,
          subtotal: Number((l.quantity * l.unitCost).toFixed(2)),
          serialNumber: l.category === 'Servicios' ? '' : l.serialNumber
        }))
      };

      const updatedNotes = isEditing
        ? purchaseNotes.map(n => (n.id === noteId ? savedNote : n))
        : [savedNote, ...purchaseNotes];

      setPurchaseNotes(updatedNotes);
      saveLocalNotes(updatedNotes);
      setActivePurchaseNote(savedNote);

      const createdMsg =
        createdProductNames.length > 0
          ? ` (Nuevos en catálogo: ${createdProductNames.join(', ')})`
          : '';
      setStatusBanner(
        isEditing
          ? `Nota de compra N° ${cleanNoteNum} actualizada y stock recalculado.${createdMsg}`
          : `Nota de compra N° ${cleanNoteNum} guardada y catálogo actualizado.${createdMsg}`
      );

      cancelEditingNote(updatedNotes);
    } finally {
      setSavingNote(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  const filteredInventory = items.filter(item => {
    const matchesSearch =
      !searchTerm.trim() ||
      String(item.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      String(item.serial_number || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCat =
      selectedCategory === 'Todas' || item.category === selectedCategory;
    return matchesSearch && matchesCat;
  });

  const filteredNotes = purchaseNotes.filter(n => {
    if (!noteSearch.trim()) return true;
    const q = noteSearch.toLowerCase();
    return (
      String(n.noteNumber || n.id).toLowerCase().includes(q) ||
      n.supplier.toLowerCase().includes(q) ||
      n.items.some(
        i =>
          i.name.toLowerCase().includes(q) ||
          String(i.serialNumber || '').toLowerCase().includes(q)
      )
    );
  });

  const categories = Array.from(
    new Set([
      ...BASE_CATEGORIES,
      ...items.map(i => i.category).filter(Boolean)
    ])
  );

  return (
    <div className="min-h-screen bg-gray-100 p-4 md:p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-wrap justify-between items-center bg-white p-4 rounded-xl shadow gap-4">
          <div className="flex items-center gap-3">
            {companyConfig.logoUrl && (
              <img
                src={companyConfig.logoUrl}
                alt="Logo"
                className="w-11 h-11 object-contain rounded"
              />
            )}
            <div>
              <h1 className="text-xl font-bold text-gray-900">
                Productos, Servicios e Inventario — {companyConfig.companyName}
              </h1>
              <p className="text-xs text-gray-500">
                Edita stock o precios directo en catálogo, registra Servicios sin stock físico, corrige o elimina notas de compra
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowHistoryModal(true)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-lg text-sm font-semibold"
            >
              Historial Notas ({purchaseNotes.length})
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="bg-slate-600 hover:bg-slate-700 text-white px-3.5 py-2 rounded-lg text-sm font-medium"
            >
              Inicio
            </button>
            <button
              type="button"
              onClick={() => navigate('/suppliers')}
              className="bg-blue-700 hover:bg-blue-800 text-white px-3.5 py-2 rounded-lg text-sm font-medium"
            >
              Proveedores
            </button>
            <button
              type="button"
              onClick={() => navigate('/clients')}
              className="bg-cyan-700 hover:bg-cyan-800 text-white px-3.5 py-2 rounded-lg text-sm font-medium"
            >
              Clientes
            </button>
            <button
              type="button"
              onClick={() => navigate('/cashbox')}
              className="bg-green-600 hover:bg-green-700 text-white px-3.5 py-2 rounded-lg text-sm font-medium"
            >
              Caja
            </button>
            <button
              type="button"
              onClick={() => navigate('/reports')}
              className="bg-purple-600 hover:bg-purple-700 text-white px-3.5 py-2 rounded-lg text-sm font-medium"
            >
              Reportes
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="bg-red-600 hover:bg-red-700 text-white px-3.5 py-2 rounded-lg text-sm font-medium"
            >
              Cerrar Sesión
            </button>
          </div>
        </div>

        {errorBanner && (
          <div className="bg-red-50 border border-red-300 text-red-900 px-4 py-3 rounded-xl flex justify-between items-center text-sm font-medium">
            <span>{errorBanner}</span>
            <button type="button" onClick={() => setErrorBanner('')} className="text-xs font-bold underline">
              Cerrar
            </button>
          </div>
        )}

        {statusBanner && (
          <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 px-4 py-3 rounded-xl flex flex-wrap justify-between items-center gap-2 text-sm font-medium">
            <span>{statusBanner}</span>
            <div className="flex items-center gap-3">
              {purchaseNotes[0] && (
                <button
                  type="button"
                  onClick={() => setActivePurchaseNote(purchaseNotes[0])}
                  className="underline font-bold text-emerald-950"
                >
                  Ver / Imprimir Nota
                </button>
              )}
              <button
                type="button"
                onClick={() => setStatusBanner('')}
                className="text-xs font-bold underline"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}

        {/* Constructor / Editor de Nota Completa de Compra */}
        <div
          className={`bg-white p-6 rounded-xl shadow border space-y-5 ${
            editingNoteId ? 'border-amber-400 ring-2 ring-amber-200' : 'border-gray-100'
          }`}
        >
          <div className="flex flex-wrap justify-between items-center border-b pb-3 gap-2">
            <div>
              <h2 className="text-lg font-bold text-gray-900">
                {editingNoteId
                  ? `Corrigiendo Nota de Compra N° ${noteNumber}`
                  : 'Cargar Nota Completa de Compra / Servicio'}
              </h2>
              <p className="text-xs text-gray-500">
                Asigna el N° de Nota, selecciona o escribe proveedor y agrega equipos o Servicios
              </p>
            </div>
            <div className="flex items-center gap-2">
              {editingNoteId && (
                <button
                  type="button"
                  onClick={() => cancelEditingNote()}
                  className="bg-gray-200 hover:bg-gray-300 text-gray-800 text-xs font-semibold px-3.5 py-2 rounded-lg"
                >
                  Cancelar Corrección
                </button>
              )}
              {purchaseNotes.length > 0 && !editingNoteId && (
                <button
                  type="button"
                  onClick={() => setActivePurchaseNote(purchaseNotes[0])}
                  className="bg-gray-900 hover:bg-black text-white text-xs font-semibold px-3.5 py-2 rounded-lg"
                >
                  Imprimir Última Nota ({purchaseNotes[0].noteNumber || purchaseNotes[0].id})
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-3 bg-gray-50 p-4 rounded-lg border">
            <div>
              <label className="block text-xs font-bold text-indigo-900 mb-1">
                N° Nota de Compra
              </label>
              <input
                type="text"
                value={noteNumber}
                onChange={e => setNoteNumber(e.target.value)}
                placeholder="Ej. NC-0001"
                className="w-full p-2 border border-indigo-300 rounded-lg text-sm font-mono font-bold text-indigo-950 bg-white"
              />
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-xs font-semibold text-gray-700">
                  Proveedor
                </label>
                <button
                  type="button"
                  onClick={() => navigate('/suppliers')}
                  className="text-[11px] text-blue-600 hover:underline font-semibold"
                >
                  + Gestionar
                </button>
              </div>
              <input
                type="text"
                list="registered-suppliers-list"
                value={supplier}
                onChange={e => setSupplier(e.target.value)}
                placeholder="Selecciona o escribe proveedor"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm bg-white"
              />
              <datalist id="registered-suppliers-list">
                {suppliersList.map(sup => (
                  <option key={sup.id} value={sup.name}>
                    {sup.nit ? `NIT: ${sup.nit}` : ''}
                  </option>
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Condición de Pago
              </label>
              <select
                value={paymentStatus}
                onChange={e =>
                  setPaymentStatus(e.target.value as 'Pagado' | 'Crédito Pendiente')
                }
                className="w-full p-2 border border-gray-300 rounded-lg text-sm bg-white"
              >
                <option value="Pagado">Pagado</option>
                <option value="Crédito Pendiente">Crédito Pendiente</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Monto Pagado (Bs.)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={paymentStatus === 'Pagado'}
                value={paymentStatus === 'Pagado' ? draftTotal.toFixed(2) : amountPaidInput}
                onChange={e => setAmountPaidInput(e.target.value)}
                placeholder="0.00"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm bg-white disabled:bg-gray-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Observación / Factura Ref.
              </label>
              <input
                type="text"
                value={noteObservations}
                onChange={e => setNoteObservations(e.target.value)}
                placeholder="Opcional"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm bg-white"
              />
            </div>
          </div>

          <form
            onSubmit={handleAddLineToNote}
            className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Categoría
              </label>
              <select
                value={lineCategory}
                onChange={e => handleLineCategoryChange(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm bg-white"
              >
                {categories.map(cat => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Existente (Opcional)
              </label>
              <select
                value={selectedExistingId}
                onChange={e => handleSelectExistingProduct(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm bg-white"
              >
                <option value="">-- Nuevo o escribir --</option>
                {items.map(prod => (
                  <option key={prod.id} value={prod.id}>
                    {prod.name} {prod.category === 'Servicios' ? '(Servicio)' : `(Stock: ${prod.stock})`}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                {lineCategory === 'Servicios' ? 'Servicio Técnico' : 'Producto'}
              </label>
              <input
                type="text"
                value={lineName}
                onChange={e => setLineName(e.target.value)}
                placeholder={
                  lineCategory === 'Servicios'
                    ? 'Ej. Mantenimiento preventivo / Formateo'
                    : 'Ej. Laptop Dell Latitude 5420'
                }
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div className="md:col-span-1">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                N° Serie
              </label>
              <input
                type="text"
                disabled={lineCategory === 'Servicios'}
                value={lineCategory === 'Servicios' ? '' : lineSerial}
                onChange={e => setLineSerial(e.target.value)}
                placeholder={lineCategory === 'Servicios' ? 'N/A' : 'SN-...'}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm font-mono disabled:bg-gray-100"
              />
            </div>

            <div className="md:col-span-1">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Cant.
              </label>
              <input
                type="number"
                min="1"
                value={lineQty}
                onChange={e => setLineQty(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div className="md:col-span-1">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Costo
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={lineCost}
                onChange={e => setLineCost(e.target.value)}
                placeholder="0.00"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div className="md:col-span-2 flex gap-2">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  P. Venta
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={linePrice}
                  onChange={e => setLinePrice(e.target.value)}
                  placeholder="0.00"
                  className="w-full p-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <button
                type="submit"
                className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded-lg text-sm font-bold shrink-0"
              >
                + Ítem
              </button>
            </div>
          </form>

          {draftLines.length > 0 && (
            <div className="border rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-gray-100 border-b text-xs uppercase text-gray-600">
                    <th className="p-2.5">Ítem</th>
                    <th className="p-2.5">Categoría</th>
                    <th className="p-2.5">N° Serie</th>
                    <th className="p-2.5">Catálogo</th>
                    <th className="p-2.5 text-center">Cant.</th>
                    <th className="p-2.5 text-right">Costo Unit.</th>
                    <th className="p-2.5 text-right">Subtotal</th>
                    <th className="p-2.5 text-center">Quitar</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {draftLines.map(line => (
                    <tr key={line.tempId}>
                      <td className="p-2.5 font-semibold text-gray-900">{line.itemName}</td>
                      <td className="p-2.5 text-xs text-gray-600">{line.category}</td>
                      <td className="p-2.5 font-mono text-xs text-blue-700">
                        {line.category === 'Servicios' ? 'Sin stock físico' : line.serialNumber || '—'}
                      </td>
                      <td className="p-2.5 text-xs">
                        {line.category === 'Servicios' ? (
                          <span className="bg-purple-100 text-purple-800 px-2 py-0.5 rounded font-bold">
                            Servicio
                          </span>
                        ) : line.isNewProduct ? (
                          <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded font-bold">
                            Nuevo (se creará)
                          </span>
                        ) : (
                          <span className="bg-blue-100 text-blue-800 px-2 py-0.5 rounded font-semibold">
                            Existente (+Stock)
                          </span>
                        )}
                      </td>
                      <td className="p-2.5 text-center font-bold">{line.quantity}</td>
                      <td className="p-2.5 text-right">Bs. {line.unitCost.toFixed(2)}</td>
                      <td className="p-2.5 text-right font-bold">
                        Bs. {(line.quantity * line.unitCost).toFixed(2)}
                      </td>
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveDraftLine(line.tempId)}
                          className="text-xs text-red-600 hover:underline font-semibold"
                        >
                          Quitar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex flex-wrap justify-between items-center bg-gray-50 p-4 border-t gap-3">
                <div className="text-sm space-x-4">
                  <span>
                    Nota: <strong className="font-mono text-indigo-900">{noteNumber || 'Sin número'}</strong>
                  </span>
                  <span>
                    Total: <strong>Bs. {draftTotal.toFixed(2)}</strong>
                  </span>
                  <span>
                    Pagado: <strong className="text-emerald-700">Bs. {computedPaidAmount.toFixed(2)}</strong>
                  </span>
                  {computedPendingAmount > 0 && (
                    <span>
                      Saldo: <strong className="text-amber-700">Bs. {computedPendingAmount.toFixed(2)}</strong>
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={savingNote}
                  onClick={handleSavePurchaseNote}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-lg text-sm font-bold disabled:bg-gray-300"
                >
                  {savingNote
                    ? 'Guardando...'
                    : editingNoteId
                    ? 'Guardar Cambios de la Nota'
                    : `Guardar Nota ${noteNumber || ''}`}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Catálogo y Stock Actual con edición rápida y modal */}
        <div className="bg-white p-6 rounded-xl shadow border border-gray-100">
          <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
            <h2 className="text-lg font-bold text-gray-900">
              Catálogo y Stock Actual ({filteredInventory.length})
            </h2>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Buscar ítem o serie..."
                className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm"
              />
              <select
                value={selectedCategory}
                onChange={e => setSelectedCategory(e.target.value)}
                className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white"
              >
                <option value="Todas">Todas las categorías</option>
                {categories.map(cat => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-gray-500">Cargando inventario...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b text-xs uppercase text-gray-600">
                    <th className="p-2.5">Producto / Servicio</th>
                    <th className="p-2.5">N° Serie</th>
                    <th className="p-2.5">Categoría</th>
                    <th className="p-2.5 text-center">Stock</th>
                    <th className="p-2.5 text-right">Costo</th>
                    <th className="p-2.5 text-right">Precio Venta</th>
                    <th className="p-2.5 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredInventory.map(prod => (
                    <tr key={prod.id} className="hover:bg-gray-50">
                      <td className="p-2.5 font-medium text-gray-900">{prod.name}</td>
                      <td className="p-2.5 font-mono text-xs text-blue-700">
                        {prod.category === 'Servicios' ? '—' : prod.serial_number || '—'}
                      </td>
                      <td className="p-2.5 text-xs text-gray-600">{prod.category}</td>
                      <td className="p-2.5 text-center font-bold">
                        {prod.category === 'Servicios' ? (
                          <span className="bg-purple-100 text-purple-800 px-2 py-0.5 rounded text-xs">
                            Servicio
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleQuickStockDelta(prod, -1)}
                              className="w-6 h-6 rounded bg-gray-200 hover:bg-gray-300 text-gray-800 font-bold text-xs"
                              title="Restar 1"
                            >
                              -
                            </button>
                            <span className="min-w-[24px]">{prod.stock}</span>
                            <button
                              type="button"
                              onClick={() => handleQuickStockDelta(prod, 1)}
                              className="w-6 h-6 rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-800 font-bold text-xs"
                              title="Aumentar 1"
                            >
                              +
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="p-2.5 text-right">
                        Bs. {Number(prod.cost || 0).toFixed(2)}
                      </td>
                      <td className="p-2.5 text-right font-semibold text-emerald-700">
                        Bs. {Number(prod.price || 0).toFixed(2)}
                      </td>
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => openEditInventoryModal(prod)}
                          className="bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-semibold px-2.5 py-1 rounded"
                        >
                          Editar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Modal Editar Producto / Servicio en Inventario */}
      {editingItem && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center p-4 z-50 overflow-y-auto">
          <form
            onSubmit={handleSaveInventoryItemEdit}
            className="bg-white rounded-xl shadow-2xl max-w-lg w-full p-6 border border-gray-200 space-y-4"
          >
            <div className="flex justify-between items-center border-b pb-2">
              <h2 className="text-lg font-bold text-gray-900">Editar Ítem del Catálogo</h2>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="text-sm font-bold text-gray-500 hover:text-gray-900"
              >
                Cerrar
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Nombre</label>
                <input
                  type="text"
                  value={editItemName}
                  onChange={e => setEditItemName(e.target.value)}
                  className="w-full p-2 border border-gray-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Categoría</label>
                  <select
                    value={editItemCategory}
                    onChange={e => {
                      const val = e.target.value;
                      setEditItemCategory(val);
                      if (val === 'Servicios') {
                        setEditItemCondition('Servicio');
                        setEditItemStock('0');
                        setEditItemSerial('');
                      }
                    }}
                    className="w-full p-2 border border-gray-300 rounded-lg bg-white"
                  >
                    {categories.map(cat => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Estado</label>
                  <input
                    type="text"
                    disabled={editItemCategory === 'Servicios'}
                    value={editItemCategory === 'Servicios' ? 'Servicio' : editItemCondition}
                    onChange={e => setEditItemCondition(e.target.value)}
                    className="w-full p-2 border border-gray-300 rounded-lg disabled:bg-gray-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Stock</label>
                  <input
                    type="number"
                    min="0"
                    disabled={editItemCategory === 'Servicios'}
                    value={editItemCategory === 'Servicios' ? '0' : editItemStock}
                    onChange={e => setEditItemStock(e.target.value)}
                    className="w-full p-2 border border-gray-300 rounded-lg disabled:bg-gray-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Costo (Bs.)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editItemCost}
                    onChange={e => setEditItemCost(e.target.value)}
                    className="w-full p-2 border border-gray-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">P. Venta (Bs.)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editItemPrice}
                    onChange={e => setEditItemPrice(e.target.value)}
                    className="w-full p-2 border border-gray-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">N° Serie</label>
                <input
                  type="text"
                  disabled={editItemCategory === 'Servicios'}
                  value={editItemCategory === 'Servicios' ? '' : editItemSerial}
                  onChange={e => setEditItemSerial(e.target.value)}
                  className="w-full p-2 border border-gray-300 rounded-lg font-mono disabled:bg-gray-100"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="bg-gray-200 hover:bg-gray-300 text-gray-800 px-4 py-2 rounded-lg text-sm font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingItemEdit}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-sm font-bold disabled:bg-gray-300"
              >
                {savingItemEdit ? 'Guardando...' : 'Guardar Cambios'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Historial de Notas de Compra */}
      {showHistoryModal && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl max-w-5xl w-full p-6 border border-gray-200 my-8 space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h2 className="text-lg font-bold text-gray-900">
                  Historial de Notas de Compra
                </h2>
                <p className="text-xs text-gray-500">
                  Consulta por número de nota, corrige, elimina o imprime cualquier nota guardada
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="text-sm font-bold text-gray-600 hover:text-gray-900"
              >
                Cerrar
              </button>
            </div>

            <input
              type="text"
              value={noteSearch}
              onChange={e => setNoteSearch(e.target.value)}
              placeholder="Buscar por N° de nota de compra, proveedor, producto o número de serie..."
              className="w-full p-2.5 border border-gray-300 rounded-lg text-sm"
            />

            <div className="max-h-[440px] overflow-y-auto border rounded-lg">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b text-xs uppercase text-gray-600">
                    <th className="p-2.5">N° Nota</th>
                    <th className="p-2.5">Fecha</th>
                    <th className="p-2.5">Proveedor</th>
                    <th className="p-2.5">Ítems y Series</th>
                    <th className="p-2.5 text-right">Total</th>
                    <th className="p-2.5 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredNotes.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-4 text-center text-gray-500">
                        No hay notas de compra registradas.
                      </td>
                    </tr>
                  ) : (
                    filteredNotes.map(n => (
                      <tr key={n.id} className="hover:bg-gray-50">
                        <td className="p-2.5 font-mono text-xs font-extrabold text-indigo-900">
                          {n.noteNumber || n.id}
                        </td>
                        <td className="p-2.5 text-xs text-gray-500">
                          {new Date(n.createdAt).toLocaleString()}
                        </td>
                        <td className="p-2.5 font-medium">{n.supplier}</td>
                        <td className="p-2.5 text-xs text-gray-600">
                          {n.items
                            .map(
                              i =>
                                `${i.quantity}x ${i.name}${
                                  i.serialNumber ? ` [S/N: ${i.serialNumber}]` : ''
                                }`
                            )
                            .join(', ')}
                        </td>
                        <td className="p-2.5 text-right font-bold">
                          Bs. {n.totalCost.toFixed(2)}
                        </td>
                        <td className="p-2.5 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setShowHistoryModal(false);
                                setActivePurchaseNote(n);
                              }}
                              className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-2.5 py-1 rounded"
                            >
                              Ver / Imprimir
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditingNote(n)}
                              className="bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-semibold px-2.5 py-1 rounded"
                            >
                              Corregir
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePurchaseNote(n, true)}
                              className="bg-red-100 hover:bg-red-200 text-red-700 text-xs font-semibold px-2.5 py-1 rounded"
                            >
                              Eliminar
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Imprimible: Nota de Compra */}
      {activePurchaseNote && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full p-6 border border-gray-300 my-8">
            <style>{`
              @media print {
                body * { visibility: hidden; }
                #printable-purchase-note, #printable-purchase-note * { visibility: visible; }
                #printable-purchase-note { position: absolute; left: 0; top: 0; width: 100%; padding: 20px; }
                .no-print-purchase-note { display: none !important; }
              }
            `}</style>

            <div id="printable-purchase-note" className="space-y-4 text-gray-900">
              <div className="flex justify-between items-start border-b-2 border-gray-800 pb-4">
                <div className="flex items-center gap-3">
                  {companyConfig.logoUrl && (
                    <img
                      src={companyConfig.logoUrl}
                      alt="Logo"
                      className="w-12 h-12 object-contain"
                    />
                  )}
                  <div>
                    <h2 className="text-lg font-extrabold uppercase">
                      {companyConfig.companyName}
                    </h2>
                    {companyConfig.nit && (
                      <p className="text-xs text-gray-600">NIT: {companyConfig.nit}</p>
                    )}
                    {companyConfig.address && (
                      <p className="text-xs text-gray-600">{companyConfig.address}</p>
                    )}
                    {companyConfig.phone && (
                      <p className="text-xs text-gray-600">Tel: {companyConfig.phone}</p>
                    )}
                  </div>
                </div>

                <div className="text-right">
                  <span className="inline-block bg-gray-900 text-white text-xs font-bold px-3 py-1 rounded uppercase">
                    Nota de Compra
                  </span>
                  <p className="text-sm font-mono font-extrabold text-gray-900 mt-1">
                    N° {activePurchaseNote.noteNumber || activePurchaseNote.id}
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {new Date(activePurchaseNote.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-gray-50 p-3 rounded border text-xs">
                <div>
                  <span className="font-bold">Proveedor:</span> {activePurchaseNote.supplier}
                </div>
                <div>
                  <span className="font-bold">Estado de Pago:</span>{' '}
                  {activePurchaseNote.paymentStatus}
                </div>
                {activePurchaseNote.notes && (
                  <div className="col-span-2">
                    <span className="font-bold">Observación:</span> {activePurchaseNote.notes}
                  </div>
                )}
              </div>

              <table className="w-full text-left border-collapse border border-gray-300 text-xs">
                <thead>
                  <tr className="bg-gray-100 border-b border-gray-300 font-bold uppercase">
                    <th className="p-2 border-r border-gray-300 text-center">Cant.</th>
                    <th className="p-2 border-r border-gray-300">Producto / Servicio</th>
                    <th className="p-2 border-r border-gray-300">N° Serie</th>
                    <th className="p-2 border-r border-gray-300 text-right">Costo Unit.</th>
                    <th className="p-2 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-300">
                  {activePurchaseNote.items.map((it, idx) => (
                    <tr key={`${it.name}-${idx}`}>
                      <td className="p-2 border-r border-gray-300 text-center font-bold">
                        {it.quantity}
                      </td>
                      <td className="p-2 border-r border-gray-300">{it.name}</td>
                      <td className="p-2 border-r border-gray-300 font-mono text-blue-800">
                        {it.category === 'Servicios' ? 'Servicio' : it.serialNumber || '—'}
                      </td>
                      <td className="p-2 border-r border-gray-300 text-right">
                        Bs. {Number(it.unitCost || 0).toFixed(2)}
                      </td>
                      <td className="p-2 text-right font-semibold">
                        Bs. {Number(it.subtotal || 0).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-gray-50 font-bold">
                    <td colSpan={4} className="p-2 border-r border-gray-300 text-right">
                      Pagado:
                    </td>
                    <td className="p-2 text-right text-emerald-700">
                      Bs. {Number(activePurchaseNote.amountPaid || 0).toFixed(2)}
                    </td>
                  </tr>
                  {activePurchaseNote.pendingBalance > 0 && (
                    <tr className="bg-amber-50 font-bold">
                      <td colSpan={4} className="p-2 border-r border-gray-300 text-right">
                        Saldo Pendiente:
                      </td>
                      <td className="p-2 text-right text-amber-800">
                        Bs. {Number(activePurchaseNote.pendingBalance || 0).toFixed(2)}
                      </td>
                    </tr>
                  )}
                  <tr className="bg-gray-100 border-t-2 border-gray-800 font-extrabold text-sm">
                    <td colSpan={4} className="p-2 border-r border-gray-300 text-right uppercase">
                      Total Nota de Compra:
                    </td>
                    <td className="p-2 text-right">
                      Bs. {Number(activePurchaseNote.totalCost || 0).toFixed(2)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="flex flex-wrap justify-between gap-2 pt-4 mt-4 border-t no-print-purchase-note">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => startEditingNote(activePurchaseNote)}
                  className="bg-amber-500 hover:bg-amber-600 text-white px-3.5 py-2 rounded text-sm font-semibold"
                >
                  Corregir Nota
                </button>
                <button
                  type="button"
                  onClick={() => handleDeletePurchaseNote(activePurchaseNote, true)}
                  className="bg-red-600 hover:bg-red-700 text-white px-3.5 py-2 rounded text-sm font-semibold"
                >
                  Eliminar Nota
                </button>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="bg-gray-900 hover:bg-black text-white px-4 py-2 rounded text-sm font-semibold"
                >
                  Imprimir Nota
                </button>
                <button
                  type="button"
                  onClick={() => setActivePurchaseNote(null)}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded text-sm font-semibold"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
