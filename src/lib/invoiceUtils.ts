import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export interface InvoiceItem {
  description: string;
  quantity: number;
  unit_price: number;
  total: number;
}

export interface InvoiceData {
  invoice_number: string;
  client_name: string;
  client_address?: string;
  client_email?: string;
  client_phone?: string;
  client_siret?: string;
  issue_date: string;
  due_date?: string;
  items: InvoiceItem[];
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  total: number;
  notes?: string;
  company_name?: string;
  company_address?: string;
  company_siret?: string;
  company_phone?: string;
}

export const generateInvoicePDF = (data: InvoiceData) => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header
  doc.setFontSize(24);
  doc.setTextColor(30, 64, 175);
  doc.text("FACTURE", 14, 25);

  doc.setFontSize(10);
  doc.setTextColor(100, 100, 100);
  doc.text(`N° ${data.invoice_number}`, 14, 32);

  // Company info (right side)
  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  const companyName = data.company_name || "VTC Manager";
  doc.text(companyName, pageWidth - 14, 20, { align: "right" });
  doc.setFontSize(9);
  doc.setTextColor(100, 100, 100);
  if (data.company_address) doc.text(data.company_address, pageWidth - 14, 26, { align: "right" });
  if (data.company_siret) doc.text(`SIRET: ${data.company_siret}`, pageWidth - 14, 32, { align: "right" });
  if (data.company_phone) doc.text(`Tél: ${data.company_phone}`, pageWidth - 14, 38, { align: "right" });

  // Dates
  doc.setFontSize(9);
  doc.setTextColor(80, 80, 80);
  doc.text(`Date d'émission: ${formatDate(data.issue_date)}`, 14, 45);
  if (data.due_date) doc.text(`Date d'échéance: ${formatDate(data.due_date)}`, 14, 51);

  // Client box
  const clientY = 60;
  doc.setFillColor(245, 247, 250);
  doc.roundedRect(14, clientY, pageWidth - 28, 35, 3, 3, "F");

  doc.setFontSize(8);
  doc.setTextColor(100, 100, 100);
  doc.text("FACTURER À", 20, clientY + 7);

  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  doc.text(data.client_name, 20, clientY + 14);
  doc.setFontSize(9);
  doc.setTextColor(80, 80, 80);
  let clientLineY = clientY + 20;
  if (data.client_address) { doc.text(data.client_address, 20, clientLineY); clientLineY += 5; }
  if (data.client_email) { doc.text(data.client_email, 20, clientLineY); clientLineY += 5; }
  if (data.client_siret) { doc.text(`SIRET: ${data.client_siret}`, 20, clientLineY); }

  // Items table
  const tableY = clientY + 42;
  autoTable(doc, {
    startY: tableY,
    head: [["Description", "Qté", "Prix unitaire", "Total"]],
    body: data.items.map((item) => [
      item.description,
      item.quantity.toString(),
      `${item.unit_price.toFixed(2)} €`,
      `${item.total.toFixed(2)} €`,
    ]),
    headStyles: {
      fillColor: [30, 64, 175],
      textColor: [255, 255, 255],
      fontSize: 9,
    },
    bodyStyles: { fontSize: 9 },
    alternateRowStyles: { fillColor: [245, 247, 250] },
    columnStyles: {
      0: { cellWidth: "auto" },
      1: { cellWidth: 20, halign: "center" },
      2: { cellWidth: 35, halign: "right" },
      3: { cellWidth: 35, halign: "right" },
    },
    margin: { left: 14, right: 14 },
  });

  // Totals
  const finalY = (doc as any).lastAutoTable.finalY + 10;
  const totalsX = pageWidth - 80;

  doc.setFontSize(9);
  doc.setTextColor(80, 80, 80);
  doc.text("Sous-total HT:", totalsX, finalY);
  doc.text(`${data.subtotal.toFixed(2)} €`, pageWidth - 14, finalY, { align: "right" });

  doc.text(`TVA (${data.tax_rate}%):`, totalsX, finalY + 7);
  doc.text(`${data.tax_amount.toFixed(2)} €`, pageWidth - 14, finalY + 7, { align: "right" });

  doc.setDrawColor(200, 200, 200);
  doc.line(totalsX, finalY + 11, pageWidth - 14, finalY + 11);

  doc.setFontSize(12);
  doc.setTextColor(30, 64, 175);
  doc.text("Total TTC:", totalsX, finalY + 18);
  doc.text(`${data.total.toFixed(2)} €`, pageWidth - 14, finalY + 18, { align: "right" });

  // Notes
  if (data.notes) {
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 100);
    doc.text("Notes:", 14, finalY + 30);
    doc.text(data.notes, 14, finalY + 36, { maxWidth: pageWidth - 28 });
  }

  // Footer
  const footerY = doc.internal.pageSize.getHeight() - 15;
  doc.setFontSize(7);
  doc.setTextColor(150, 150, 150);
  doc.text("Facture générée par VTC Manager", pageWidth / 2, footerY, { align: "center" });

  doc.save(`facture_${data.invoice_number}.pdf`);
};

const formatDate = (dateStr: string) => {
  const date = new Date(dateStr);
  return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
};

export const generateInvoiceNumber = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const rand = String(Math.floor(Math.random() * 9999)).padStart(4, "0");
  return `FAC-${year}${month}-${rand}`;
};
