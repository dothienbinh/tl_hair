import { inferCustomerType } from './customer-type';

describe('customer type', () => {
  it('classifies the category name before the rest of the category list', () => {
    expect(inferCustomerType('Hair salon', 'Hair extensions supplier')).toBe('salon');
    expect(inferCustomerType('Hair extensions supplier')).toBe('vendor');
    expect(inferCustomerType('Beauty supply store')).toBe('beauty_supply');
    expect(inferCustomerType('Beauty product supplier')).toBe('beauty_supply');
    expect(inferCustomerType('Barber supply store')).toBe('beauty_supply');
    expect(inferCustomerType('Wig shop')).toBe('beauty_supply');
    expect(inferCustomerType('Hair extension technician')).toBe('salon');
    expect(inferCustomerType('Department store')).toBe('other');
    expect(inferCustomerType('Service establishment', 'Beauty salon')).toBe('salon');
    expect(inferCustomerType()).toBe('other');
  });
});
