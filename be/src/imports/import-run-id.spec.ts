import { BadRequestException } from '@nestjs/common';
import { resolveImportRunId } from './imports.service';

describe('import run id', () => {
  it('treats a missing runId as optional so the import id can be used', () => {
    expect(resolveImportRunId(undefined)).toBeUndefined();
    expect(resolveImportRunId(null)).toBeUndefined();
    expect(resolveImportRunId('')).toBeUndefined();
    expect(resolveImportRunId('  ')).toBeUndefined();
    expect(resolveImportRunId(' RUN_1 ')).toBe('RUN_1');
  });

  it('rejects a runId that is not a string', () => {
    expect(() => resolveImportRunId(12)).toThrow(BadRequestException);
    expect(() => resolveImportRunId('x'.repeat(301))).toThrow(BadRequestException);
  });
});
