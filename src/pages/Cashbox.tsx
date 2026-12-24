import { downloadSalesNotePdf } from '../utils/salesNotePdf';

// Reemplaza el bloque de botones del modal de Nota de Venta en Cashbox.tsx por este:
const saleNoteModalActions = (
  <div className="flex flex-wrap justify-end gap-2 pt-4 mt-4 border-t no-print-sale-note">
    <button
      type="button"
      onClick={() =>
        downloadSalesNotePdf({
          noteNumber: activeSaleNote.noteNumber || activeSaleNote.id,
          createdAt: activeSaleNote.createdAt,
          companyName: companyConfig.companyName || 'REUTILIZANET',
          nit: companyConfig.nit,
          address: companyConfig.address || 'La Paz - Bolivia',
          phone: companyConfig.phone,
          clientName: activeSaleNote.clientName || 'Cliente General',
          clientNit: activeSaleNote.clientNit,
          paymentMethod: activeSaleNote.paymentMethod,
          paymentStatus: activeSaleNote.paymentStatus,
          notes: activeSaleNote.notes,
          items: activeSaleNote.items.map(it => ({
            name: it.name,
            serialNumber: it.serialNumber,
            category: it.category,
            quantity: it.quantity,
            unitPrice: it.unitPrice,
            subtotal: it.subtotal
          })),
          totalAmount: activeSaleNote.totalAmount,
          amountPaid: activeSaleNote.amountPaid,
          pendingBalance: activeSaleNote.pendingBalance
        })
      }
      className="bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 rounded text-sm font-semibold"
    >
      Descargar PDF
    </button>
    <button
      type="button"
      onClick={() => window.print()}
      className="bg-gray-900 hover:bg-black text-white px-4 py-2 rounded text-sm font-semibold"
    >
      Imprimir Nota
    </button>
    <button
      type="button"
      onClick={() => setActiveSaleNote(null)}
      className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded text-sm font-semibold"
    >
      Cerrar
    </button>
  </div>
);

export default Cashbox;
