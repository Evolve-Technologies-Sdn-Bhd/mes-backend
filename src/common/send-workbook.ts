import { Response } from 'express';

// Sends a generated .xlsx as a download. The three headers are the same for
// every import template, and getting the content type wrong is the difference
// between Excel opening the file and the browser showing binary, so they live
// in one place rather than being retyped per route.
export function sendWorkbook(res: Response, buffer: Buffer, filename: string) {
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Length', buffer.length);
  res.end(buffer);
}
