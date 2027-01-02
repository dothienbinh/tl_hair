import { PricingService } from './pricing.service';
import { DEFAULT_MARKET_GROUPS, DEFAULT_PRICES } from './pricing.seed';

const records = (data: any[]) => ({ find: () => ({ lean: () => ({ exec: async () => data.map((value) => ({ data: value })) }) }) }) as any;
const pricing = () => new PricingService(records([]), records([]), records(DEFAULT_MARKET_GROUPS), records([]), records([]), records([]), records([]), records([]), records([]), {} as any, {} as any, {} as any);
const actor: any = { kind: 'user', id: 'admin', role: 'admin', scopes: [], label: 'Admin' };
const groups = () => DEFAULT_MARKET_GROUPS.map((group: any) => ({ ...group, countries: [...group.countries] }));

describe('market group validation', () => {
  it('requires a nonempty unique name of at most 60 trimmed characters', async () => {
    const service = pricing();
    await expect(service.replaceCollection('marketGroups', [{ ...groups()[0], name: '  ' }], actor)).rejects.toThrow('Tên nhóm thị trường không được để trống');
    await expect(service.replaceCollection('marketGroups', [{ ...groups()[0], name: 'Same' }, { ...groups()[1], name: 'Same' }], actor)).rejects.toThrow('Tên nhóm thị trường bị trùng');
    await expect(service.replaceCollection('marketGroups', [{ ...groups()[0], name: 'x'.repeat(61) }], actor)).rejects.toThrow('60 ký tự');
  });

  it('allows only one unlisted default and one owner per country', async () => {
    const service = pricing();
    await expect(service.replaceCollection('marketGroups', groups().map((group: any) => ({ ...group, defaultForUnlisted: true })), actor)).rejects.toThrow('Chỉ một nhóm được làm mặc định');
    const duplicate = groups();
    duplicate[1].countries = ['MX'];
    await expect(service.replaceCollection('marketGroups', duplicate, actor)).rejects.toThrow('MX');
  });

  it('rejects any attempt to alter the stored market A Double Drawn price rows', async () => {
    const service = new PricingService(records(DEFAULT_PRICES), records([]), records(DEFAULT_MARKET_GROUPS), records([]), records([]), records([]), records([]), records([]), records([]), {} as any, {} as any, {} as any);
    const rows = DEFAULT_PRICES.map((row: any) => ({ ...row }));
    const protectedRow = rows.find((row: any) => row.table === 1 && row.grade === 'Double Drawn');
    protectedRow.amountCents += 1;
    await expect(service.replaceCollection('prices', rows, actor)).rejects.toThrow('Giá Double Drawn của bảng thị trường A không dùng, không sửa được');
  });
});
