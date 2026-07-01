/**
 * AMBULINK Export Service
 * Export data to CSV and PDF
 */

import apiClient from './apiClient';

/**
 * Convert array of objects to CSV and trigger download
 */
export const exportToCSV = (data: any[], filename: string) => {
  if (!data || data.length === 0) {
    throw new Error('No data to export');
  }

  // Get headers from first object
  const headers = Object.keys(data[0]);
  
  // Create CSV content
  const csvContent = [
    headers.join(','), // Header row
    ...data.map(row => 
      headers.map(header => {
        const value = row[header];
        // Escape commas and quotes
        if (typeof value === 'string' && (value.includes(',') || value.includes('"'))) {
          return `"${value.replace(/"/g, '""')}"`;
        }
        return value;
      }).join(',')
    )
  ].join('\n');

  // Create blob and trigger download
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename}.csv`);
  link.style.visibility = 'hidden';
  
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

/**
 * Request PDF export from API and trigger download
 */
export const exportToPDF = async (
  reportType: string,
  params: Record<string, any>
) => {
  try {
    const response = await apiClient.get('/reports/export', {
      params: {
        format: 'pdf',
        reportType,
        ...params,
      },
      responseType: 'blob',
    });

    // Create blob and trigger download
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    
    const filename = `${reportType}_${new Date().toISOString().split('T')[0]}.pdf`;
    
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch (error) {
    console.error('Failed to export PDF:', error);
    throw error;
  }
};

/**
 * Export table data to Excel (via CSV)
 */
export const exportToExcel = (data: any[], filename: string) => {
  // Excel can open CSV files
  exportToCSV(data, filename);
};
