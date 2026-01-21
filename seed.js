import { MongoClient, ObjectId } from "mongodb";

const MONGO_URI = "mongodb+srv://root:root@cluster.gkjhaft.mongodb.net/e6sigma?appName=Cluster";
const DATABASE_NAME = "salesDB";

async function seedDatabase() {
  const client = new MongoClient(MONGO_URI);
  
  try {
    await client.connect();
    console.log("Connected to MongoDB");
    
    const db = client.db(DATABASE_NAME);
    
    // Clear existing collections
    await db.collection('customers').deleteMany({});
    await db.collection('products').deleteMany({});
    await db.collection('categories').deleteMany({});
    await db.collection('invoices').deleteMany({});
    
    console.log("Cleared existing data");
    
    // Create sample categories
    const categories = [
      { _id: new ObjectId(), name: "Electronics" },
      { _id: new ObjectId(), name: "Clothing" },
      { _id: new ObjectId(), name: "Books" },
      { _id: new ObjectId(), name: "Home & Garden" },
      { _id: new ObjectId(), name: "Sports" },
      { _id: new ObjectId(), name: "Bakery" }
    ];
    
    await db.collection('categories').insertMany(categories);
    console.log("Inserted categories:", categories.length);
    
    // Create sample customers
    const customers = [
      { 
        _id: new ObjectId(), 
        name: "John Smith", 
        email: "john.smith@email.com", 
        phone: "+1-555-0101", 
        region: "West", 
        zone: "California" 
      },
      { 
        _id: new ObjectId(), 
        name: "Sarah Johnson", 
        email: "sarah.j@email.com", 
        phone: "+1-555-0102", 
        region: "East", 
        zone: "New York" 
      },
      { 
        _id: new ObjectId(), 
        name: "Mike Davis", 
        email: "mike.davis@email.com", 
        phone: "+1-555-0103", 
        region: "Central", 
        zone: "Texas" 
      },
      { 
        _id: new ObjectId(), 
        name: "Emma Wilson", 
        email: "emma.wilson@email.com", 
        phone: "+1-555-0104", 
        region: "West", 
        zone: "Pune" 
      },
      { 
        _id: new ObjectId(), 
        name: "Robert Brown", 
        email: "robert.brown@email.com", 
        phone: "+1-555-0105", 
        region: "North", 
        zone: "Seattle" 
      }
    ];
    
    await db.collection('customers').insertMany(customers);
    console.log("Inserted customers:", customers.length);
    
    // Create sample products
    const products = [
      { 
        _id: new ObjectId(), 
        name: "Laptop", 
        price: 999.99, 
        category_id: categories[0]._id // Electronics
      },
      { 
        _id: new ObjectId(), 
        name: "T-Shirt", 
        price: 29.99, 
        category_id: categories[1]._id // Clothing
      },
      { 
        _id: new ObjectId(), 
        name: "JavaScript Guide", 
        price: 49.99, 
        category_id: categories[2]._id // Books
      },
      { 
        _id: new ObjectId(), 
        name: "Garden Tools Set", 
        price: 149.99, 
        category_id: categories[3]._id // Home & Garden
      },
      { 
        _id: new ObjectId(), 
        name: "Basketball", 
        price: 39.99, 
        category_id: categories[4]._id // Sports
      },
      { 
        _id: new ObjectId(), 
        name: "Bread", 
        price: 3.99, 
        category_id: categories[5]._id // Bakery
      }
    ];
    
    await db.collection('products').insertMany(products);
    console.log("Inserted products:", products.length);
    
    // Create sample invoices
    const invoices = [
      { 
        _id: new ObjectId(),
        customer_id: customers[0]._id, // John Smith
        product_id: products[0]._id,   // Laptop
        category_id: categories[0]._id, // Electronics
        invoice_date: new Date("2024-01-15"),
        quantity: 1,
        total_amount: 999.99
      },
      { 
        _id: new ObjectId(),
        customer_id: customers[1]._id, // Sarah Johnson
        product_id: products[1]._id,   // T-Shirt
        category_id: categories[1]._id, // Clothing
        invoice_date: new Date("2024-01-20"),
        quantity: 3,
        total_amount: 89.97
      },
      { 
        _id: new ObjectId(),
        customer_id: customers[2]._id, // Mike Davis
        product_id: products[2]._id,   // JavaScript Guide
        category_id: categories[2]._id, // Books
        invoice_date: new Date("2024-02-01"),
        quantity: 2,
        total_amount: 99.98
      },
      { 
        _id: new ObjectId(),
        customer_id: customers[3]._id, // Emma Wilson
        product_id: products[5]._id,   // Bread
        category_id: categories[5]._id, // Bakery
        invoice_date: new Date("2024-02-05"),
        quantity: 5,
        total_amount: 19.95
      },
      { 
        _id: new ObjectId(),
        customer_id: customers[4]._id, // Robert Brown
        product_id: products[4]._id,   // Basketball
        category_id: categories[4]._id, // Sports
        invoice_date: new Date("2024-02-10"),
        quantity: 1,
        total_amount: 39.99
      },
      { 
        _id: new ObjectId(),
        customer_id: customers[0]._id, // John Smith
        product_id: products[3]._id,   // Garden Tools
        category_id: categories[3]._id, // Home & Garden
        invoice_date: new Date("2024-02-15"),
        quantity: 1,
        total_amount: 149.99
      }
    ];
    
    await db.collection('invoices').insertMany(invoices);
    console.log("Inserted invoices:", invoices.length);
    
    // Verify the data
    console.log("\n=== DATA VERIFICATION ===");
    console.log("Customers count:", await db.collection('customers').countDocuments());
    console.log("Products count:", await db.collection('products').countDocuments());
    console.log("Categories count:", await db.collection('categories').countDocuments());
    console.log("Invoices count:", await db.collection('invoices').countDocuments());
    
    // Show sample relationships
    console.log("\n=== SAMPLE RELATIONSHIPS ===");
    const sampleInvoice = await db.collection('invoices').findOne();
    if (sampleInvoice) {
      console.log("Sample invoice relationships:");
      console.log("- Customer ID:", sampleInvoice.customer_id.toString());
      console.log("- Product ID:", sampleInvoice.product_id.toString());
      console.log("- Category ID:", sampleInvoice.category_id.toString());
      
      // Verify the references exist
      const customer = await db.collection('customers').findOne({ _id: sampleInvoice.customer_id });
      const product = await db.collection('products').findOne({ _id: sampleInvoice.product_id });
      const category = await db.collection('categories').findOne({ _id: sampleInvoice.category_id });
      
      console.log("- Customer exists:", !!customer);
      console.log("- Product exists:", !!product);
      console.log("- Category exists:", !!category);
    }
    
    console.log("\n✅ Database seeding completed successfully!");
    
  } catch (error) {
    console.error("Error seeding database:", error);
  } finally {
    await client.close();
  }
}

// Run the seeding function
seedDatabase();