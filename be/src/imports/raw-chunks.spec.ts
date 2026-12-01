import { chunkText, joinChunks } from './raw-chunks';

describe('raw import chunks', () => {
  it('joins back to the original JSON text', () => {
    const text = JSON.stringify([{ title: 'Salon', note: 'á'.repeat(20) }]);
    expect(joinChunks(chunkText(text, 8))).toBe(text);
    expect(chunkText('', 8)).toEqual([]);
  });
});
