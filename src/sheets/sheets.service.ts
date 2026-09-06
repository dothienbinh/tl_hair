import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { google, sheets_v4 } from 'googleapis';

@Injectable()
export class SheetsService {
  private readonly sheets?: sheets_v4.Sheets;
  private readonly spreadsheetId?: string;
  private readonly localRows: Record<string, Record<string, unknown>[]> = {};

  constructor(private readonly config: ConfigService) {
    this.spreadsheetId = this.config.get<string>('GOOGLE_SHEET_ID');
    const email = this.config.get<string>('GOOGLE_SERVICE_ACCOUNT_EMAIL');
    const privateKey = this.config.get<string>('GOOGLE_PRIVATE_KEY')?.replace(/\\n/g, '\n');

    if (this.spreadsheetId && email && privateKey) {
      const auth = new google.auth.JWT({
        email,
        key: privateKey,
        scopes: ['https://www.googleapis.com/auth/spreadsheets'],
      });
      this.sheets = google.sheets({ version: 'v4', auth });
    }
  }

  async appendRows(sheetName: string, rows: Record<string, unknown>[]) {
    if (!rows.length) {
      return { appended: 0 };
    }

    if (!this.sheets || !this.spreadsheetId) {
      this.localRows[sheetName] = [...(this.localRows[sheetName] ?? []), ...rows];
      return { appended: rows.length, mode: 'local-memory' };
    }

    const headers = Object.keys(rows[0]);
    const values = rows.map((row) => headers.map((header) => row[header] ?? ''));
    await this.sheets.spreadsheets.values.append({
      spreadsheetId: this.spreadsheetId,
      range: `${sheetName}!A1`,
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values,
      },
    });

    return { appended: rows.length, mode: 'google-sheets' };
  }
}
