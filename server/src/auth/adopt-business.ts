import { db } from '@/prisma/db.js';
import { hashPassword } from './password.js';
import { bindTenant, queryRows } from './tenant.js';

export class AdoptBusinessError extends Error {
  constructor() {
    super('Adopt requires zero users and exactly one business.');
    this.name = 'AdoptBusinessError';
  }
}

export const adoptExistingBusiness = async (input: {
  email: string;
  password: string;
  businessName: string;
}) => {
  const passwordHash = await hashPassword(input.password);
  const email = input.email.trim().toLowerCase();
  return db.transaction(async (tx) => {
    const prior = await queryRows(
      tx,
      tx.raw.sql`SELECT COALESCE(NULLIF(current_setting('app.business_id', true), ''), '0') AS business_id`,
      { business_id: 'pg/text@1' }
    );
    const priorId = Number(prior[0]?.business_id ?? '0');
    await tx.execute(tx.raw.sql`SELECT app_open_user(${email})`.affectedCount().build());
    const existing = await tx.orm.public.User.where({ email }).first();
    if (existing) throw new AdoptBusinessError();
    if (priorId > 0) await bindTenant(tx, priorId);

    const users = await tx.orm.public.User.select('id').all();
    const businesses = await tx.orm.public.Business.all();
    const only = businesses[0];
    if (users.length !== 0 || businesses.length !== 1 || !only) throw new AdoptBusinessError();

    const business = await tx.orm.public.Business.where({ id: only.id }).update({ name: input.businessName });
    if (!business) throw new AdoptBusinessError();
    const user = await tx.orm.public.User.create({
      business_id: business.id,
      email,
      password_hash: passwordHash
    });
    return { id: user.id, email: user.email, business_id: business.id, business_name: business.name };
  });
};

const isDirectRun = process.argv[1]?.endsWith('adopt-business.ts') === true;
if (isDirectRun) {
  if (process.env['ADOPT_EXISTING_BUSINESS'] !== '1') {
    console.error('Set ADOPT_EXISTING_BUSINESS=1 to attach an account to the single existing business.');
    process.exit(1);
  }
  const email = process.env['ADOPT_EMAIL'];
  const password = process.env['ADOPT_PASSWORD'];
  const businessName = process.env['ADOPT_BUSINESS_NAME'];
  if (!email || !password || !businessName) {
    console.error('ADOPT_EMAIL, ADOPT_PASSWORD, and ADOPT_BUSINESS_NAME are required.');
    process.exit(1);
  }
  adoptExistingBusiness({ email, password, businessName })
    .then(async (user) => {
      console.log(`Adopted business ${user.business_id} as ${user.email}`);
      await db.close();
      process.exit(0);
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    });
}
