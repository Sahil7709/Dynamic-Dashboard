import { MongoClient } from 'mongodb';

const client = new MongoClient('mongodb+srv://root:root@cluster.gkjhaft.mongodb.net/e6sigma?appName=Cluster');

async function checkData() {
  await client.connect();
  const db = client.db('salesDB');
  
  console.log('=== COLLECTION STRUCTURE CHECK ===\n');
  
  // Check customers
  const customers = await db.collection('customers').find().limit(2).toArray();
  console.log('Customers sample:');
  customers.forEach(c => {
    console.log(`  - ${c.name} (${c.region}, ${c.zone})`);
    console.log(`    ID: ${c._id.toString()}`);
  });
  
  console.log('\nInvoices sample:');
  const invoices = await db.collection('invoices').find().limit(2).toArray();
  for (let inv of invoices) {
    console.log(`  - Invoice for ${inv.total_amount} on ${inv.invoice_date.toISOString().split('T')[0]}`);
    console.log(`    Customer ID: ${inv.customer_id.toString()}`);
    console.log(`    Product ID: ${inv.product_id.toString()}`);
    console.log(`    Category ID: ${inv.category_id.toString()}`);
  }
  
  console.log('\n=== RELATIONSHIP VERIFICATION ===');
  // Verify a complete relationship chain
  const sampleInvoice = invoices[0];
  const customer = await db.collection('customers').findOne({ _id: sampleInvoice.customer_id });
  const product = await db.collection('products').findOne({ _id: sampleInvoice.product_id });
  const category = await db.collection('categories').findOne({ _id: sampleInvoice.category_id });
  
  console.log(`Invoice -> Customer: ${customer ? '✓' : '✗'} ${customer?.name || 'NOT FOUND'}`);
  console.log(`Invoice -> Product: ${product ? '✓' : '✗'} ${product?.name || 'NOT FOUND'}`);
  console.log(`Invoice -> Category: ${category ? '✓' : '✗'} ${category?.name || 'NOT FOUND'}`);
  
  await client.close();
}

checkData().catch(console.error);