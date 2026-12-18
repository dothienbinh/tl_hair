import { AuthService } from './auth.service';

describe('web session actor identity', () => {
  it('uses the user name as the actor label instead of the email', async () => {
    const service = Object.create(AuthService.prototype) as any;
    service.sessions = { findOne: () => ({ exec: async () => ({ userId: 'user-1', expiresAt: new Date(Date.now() + 60_000) }) }) };
    service.users = { findById: () => ({ exec: async () => ({ _id: { toString: () => 'user-1' }, role: 'sales_lead', name: 'Sales agent (test)', email: 'sales-agent@test.tlhairvietnam.com', active: true }) }) };
    await expect(service.authenticateSession('session-token')).resolves.toMatchObject({ label: 'Sales agent (test)' });
  });
});
