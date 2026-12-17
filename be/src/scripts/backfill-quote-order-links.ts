import mongoose from 'mongoose';

async function main() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGO_URI or MONGODB_URI is required');
  const apply = process.argv.includes('--apply');
  const unknown = process.argv.slice(2).filter((arg) => arg !== '--apply');
  if (unknown.length) throw new Error(`Unknown argument ${unknown[0]}.`);

  const connection = await mongoose.createConnection(uri).asPromise();
  try {
    const quotes = connection.collection('order_quotes');
    const orders = connection.collection('commercial_documents');
    const cursor = quotes.find({ leadId: { $exists: true, $ne: null } });
    let scanned = 0;
    let matched = 0;
    let linked = 0;
    while (await cursor.hasNext()) {
      const quote = await cursor.next();
      if (!quote) continue;
      scanned += 1;
      const escaped = String(quote.quoteNumber ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const order = await orders.find({
        leadId: String(quote.leadId),
        kind: 'order',
        cancelled: { $ne: true },
        status: { $ne: 'cancelled' },
        $or: [
          ...(quote.orderId ? [{ _id: { $in: [quote.orderId, ...(mongoose.Types.ObjectId.isValid(String(quote.orderId)) ? [new mongoose.Types.ObjectId(String(quote.orderId))] : [])] } }] : []),
          { quoteId: { $in: [String(quote._id), quote._id] } },
          { note: { $regex: `^Từ báo giá ${escaped}(?![\\w-])` } },
        ],
      }).sort({ createdAt: 1, _id: 1 }).limit(1).next();
      if (!order) continue;
      matched += 1;
      if (String(quote.orderId ?? '') === String(order._id) && quote.orderState === 'created') continue;
      if (apply) {
        await quotes.updateOne({ _id: quote._id }, { $set: { orderId: String(order._id), orderState: 'created' } });
        linked += 1;
      }
    }
    console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', scanned, matched, linked: apply ? linked : 0, wouldLink: apply ? undefined : matched }, null, 2));
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
