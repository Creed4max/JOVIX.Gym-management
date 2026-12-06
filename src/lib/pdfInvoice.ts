import { jsPDF } from 'jspdf';

function formatPdfCurrency(amount: number, currency: string = 'INR'): string {
  const prefixes: Record<string, string> = {
    INR: 'Rs. ',
    USD: '$',
    EUR: 'EUR ',
    GBP: 'GBP ',
  };
  const prefix = prefixes[currency] || 'Rs. ';
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return `${prefix}${amount.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export interface InvoicePdfInput {
  invoiceNumber: string;
  paymentDate: string;
  memberName: string;
  memberCode: string;
  planName: string;
  amount: number;
  paymentMethod: string;
  status: string;
  notes?: string | null;
  currency: string;
  gymName: string;
  gymAddress: string;
  gymPhone: string;
}

export function downloadPaymentInvoicePdf(invoice: InvoicePdfInput) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const formatCurrency = formatPdfCurrency;

  // Top Dark Brand Header
  doc.setFillColor(12, 13, 16);
  doc.rect(0, 0, pageWidth, 126, 'F');

  // Neon Green Signature Accent Bar
  doc.setFillColor(184, 255, 44);
  doc.rect(0, 122, pageWidth, 4, 'F');

  // Brand Title
  doc.setTextColor(184, 255, 44);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(26);
  doc.text('IRONCORE', 48, 56);

  doc.setTextColor(220, 224, 230);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(invoice.gymName, 48, 76);
  doc.text(invoice.gymAddress || '42 Indiranagar 100ft Road, Bengaluru 560038', 48, 91);
  doc.text(invoice.gymPhone || '+91 80 4123 8910', 48, 106);

  // Invoice Label (Right)
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('PAYMENT INVOICE', pageWidth - 48, 56, { align: 'right' });

  doc.setFont('courier', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(184, 255, 44);
  doc.text(invoice.invoiceNumber, pageWidth - 48, 76, { align: 'right' });

  doc.setTextColor(200, 204, 212);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Issued: ${invoice.paymentDate}`, pageWidth - 48, 94, { align: 'right' });
  doc.text(`Status: ${invoice.status.toUpperCase()}`, pageWidth - 48, 108, { align: 'right' });

  // Bill To & Payment Meta
  let y = 166;
  doc.setTextColor(110, 114, 124);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('BILLED TO', 48, y);
  doc.text('PAYMENT DETAILS', pageWidth / 2 + 20, y);

  y += 18;
  doc.setTextColor(20, 22, 26);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(invoice.memberName, 48, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(70, 74, 84);
  doc.text(`Member ID: ${invoice.memberCode}`, 48, y + 18);

  doc.text(`Method: ${invoice.paymentMethod}`, pageWidth / 2 + 20, y);
  doc.text(`Payment Date: ${invoice.paymentDate}`, pageWidth / 2 + 20, y + 18);

  // Line Item Table Header
  y += 58;
  doc.setFillColor(244, 245, 247);
  doc.rect(48, y, pageWidth - 96, 28, 'F');
  doc.setTextColor(40, 44, 52);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('DESCRIPTION', 60, y + 18);
  doc.text('BILLING METHOD', 310, y + 18);
  doc.text('AMOUNT', pageWidth - 60, y + 18, { align: 'right' });

  // Line Item Row
  y += 48;
  doc.setTextColor(20, 22, 26);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`${invoice.planName || 'Membership'} Subscription`, 60, y);
  if (invoice.notes) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 105, 115);
    doc.text(invoice.notes, 60, y + 16, { maxWidth: 230 });
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(60, 64, 72);
  doc.text(invoice.paymentMethod, 310, y);

  doc.setFont('courier', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(20, 22, 26);
  doc.text(formatCurrency(invoice.amount, invoice.currency), pageWidth - 60, y, {
    align: 'right',
  });

  // Divider
  y += 46;
  doc.setDrawColor(225, 228, 234);
  doc.line(48, y, pageWidth - 48, y);

  // Totals Summary
  y += 28;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(90, 95, 105);
  doc.text('Subtotal', pageWidth - 190, y);
  doc.setFont('courier', 'normal');
  doc.text(formatCurrency(invoice.amount, invoice.currency), pageWidth - 60, y, {
    align: 'right',
  });

  y += 22;
  doc.setFont('helvetica', 'normal');
  doc.text('Tax / Fees', pageWidth - 190, y);
  doc.setFont('courier', 'normal');
  doc.text(formatCurrency(0, invoice.currency), pageWidth - 60, y, { align: 'right' });

  y += 28;
  doc.setFillColor(12, 13, 16);
  doc.roundedRect(pageWidth - 220, y - 16, 172, 34, 4, 4, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('TOTAL', pageWidth - 204, y + 5);
  doc.setTextColor(184, 255, 44);
  doc.setFont('courier', 'bold');
  doc.setFontSize(12);
  doc.text(formatCurrency(invoice.amount, invoice.currency), pageWidth - 60, y + 5, {
    align: 'right',
  });

  // Footer
  doc.setDrawColor(225, 228, 234);
  doc.line(48, 760, pageWidth - 48, 760);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(120, 125, 135);
  doc.text(
    `Thank you for training with ${invoice.gymName}. This computer-generated invoice requires no physical signature.`,
    pageWidth / 2,
    782,
    { align: 'center' }
  );

  doc.save(`${invoice.invoiceNumber}.pdf`);
}
