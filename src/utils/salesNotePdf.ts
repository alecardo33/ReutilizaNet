import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface SalesNotePdfItem {
  name: string;
  serialNumber?: string;
  category?: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface SalesNotePdfData {
  noteNumber: string;
  createdAt: string;
  companyName: string;
  nit?: string;
  address?: string;
  phone?: string;
  clientName: string;
  clientNit?: string;
  paymentMethod?: string;
  paymentStatus?: string;
  notes?: string;
  items: SalesNotePdfItem[];
  totalAmount: number;
  amountPaid?: number;
  pendingBalance?: number;
}

export function downloadSalesNotePdf(note: SalesNotePdfData): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;

  doc.setFillColor(15, 23, 42);
  doc.rect(margin, 12, pageWidth - margin * 2, 22, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text((note.companyName || 'REUTILIZANET').toUpperCase(), margin + 4, 21);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const companyMeta = [
    note.nit && note.nit !== '0' ? `NIT: ${note.nit}` : '',
    note.address || 'La Paz - Bolivia',
    note.phone ? `Tel: ${note.phone}` : ''
  ]
    .filter(Boolean)
    .join('  |  ');
  doc.text(companyMeta, margin + 4, 29);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('NOTA DE VENTA', pageWidth - margin - 4, 20, { align: 'right' });
  doc.setFontSize(9);
  doc.text(`N° ${note.noteNumber || 'S/N'}`, pageWidth - margin - 4, 28, { align: 'right' });

  let y = 42;
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('Cliente:', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(note.clientName || 'Cliente General', margin + 18, y);

  doc.setFont('helvetica', 'bold');
  doc.text('Fecha:', pageWidth - margin - 58, y);
  doc.setFont('helvetica', 'normal');
  doc.text(
    new Date(note.createdAt || Date.now()).toLocaleString('es-BO'),
    pageWidth - margin - 44,
    y
  );

  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.text('NIT / CI:', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(note.clientNit || '—', margin + 18, y);

  doc.setFont('helvetica', 'bold');
  doc.text('Pago:', pageWidth - margin - 58, y);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `${note.paymentMethod || 'Efectivo'}${note.paymentStatus ? ` (${note.paymentStatus})` : ''}`,
    pageWidth - margin - 44,
    y
  );

  if (note.notes) {
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.text('Observación:', margin, y);
    doc.setFont('helvetica', 'normal');
    doc.text(note.notes, margin + 24, y);
  }

  const tableRows = note.items.map(it => [
    String(it.quantity),
    it.name,
    it.category === 'Servicios' ? 'Servicio' : it.serialNumber || '—',
    `Bs. ${Number(it.unitPrice || 0).toFixed(2)}`,
    `Bs. ${Number(it.subtotal || 0).toFixed(2)}`
  ]);

  autoTable(doc, {
    startY: y + 6,
    head: [['Cant.', 'Producto / Servicio', 'N° Serie', 'P. Unit.', 'Subtotal']],
    body: tableRows,
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [15, 23, 42]
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold'
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 16 },
      2: { cellWidth: 34 },
      3: { halign: 'right', cellWidth: 28 },
      4: { halign: 'right', cellWidth: 30 }
    },
    margin: { left: margin, right: margin }
  });

  const finalY = (doc as any).lastAutoTable?.finalY ?? y + 30;
  let ty = finalY + 8;

  const paid =
    typeof note.amountPaid === 'number' ? note.amountPaid : Number(note.totalAmount || 0);
  const pending =
    typeof note.pendingBalance === 'number'
      ? note.pendingBalance
      : Math.max(0, Number(note.totalAmount || 0) - paid);

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text('Pagado:', pageWidth - margin - 52, ty);
  doc.text(`Bs. ${paid.toFixed(2)}`, pageWidth - margin, ty, { align: 'right' });

  if (pending > 0.009) {
    ty += 6;
    doc.text('Saldo Pendiente:', pageWidth - margin - 52, ty);
    doc.text(`Bs. ${pending.toFixed(2)}`, pageWidth - margin, ty, { align: 'right' });
  }

  ty += 7;
  doc.setDrawColor(15, 23, 42);
  doc.line(pageWidth - margin - 68, ty - 4, pageWidth - margin, ty - 4);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('TOTAL:', pageWidth - margin - 52, ty + 1);
  doc.text(`Bs. ${Number(note.totalAmount || 0).toFixed(2)}`, pageWidth - margin, ty + 1, {
    align: 'right'
  });

  ty += 12;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    'Garantía: 30 días de garantía por defectos de hardware (no cubre daños físicos, líquidos ni sobrecargas).',
    margin,
    ty
  );

  const safeName = String(note.noteNumber || 'nota-venta').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Nota_Venta_${safeName}.pdf`);
}
