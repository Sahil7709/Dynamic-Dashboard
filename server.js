import express from "express";
import { MongoClient } from "mongodb";
import cors from "cors";
import buildMatch from "./src/filterBuilder.js";

const app = express();
app.use(cors());
// Increase the JSON payload limit to handle larger requests
app.use(express.json({ limit: '10mb' }));
app.use(express.static("src/public"));

const MONGO_URI =
  "mongodb+srv://root:root@cluster.gkjhaft.mongodb.net/e6sigma?appName=Cluster";

let client;

async function connectDB() {
  if (!client) {
    client = new MongoClient(MONGO_URI);
    await client.connect();
    console.log("Connected to MongoDB");
  }
  return client;
}

connectDB().catch(console.error);

app.get("/databases", async (req, res) => {
  try {
    const client = await connectDB();
    const adminDb = client.db().admin();
    const result = await adminDb.listDatabases();
    
    const databases = result.databases.filter(db => 
      !["admin", "local", "config"].includes(db.name)
    );
    
    res.json({
      success: true,
      databases: databases.map(db => ({ name: db.name, sizeOnDisk: db.sizeOnDisk }))
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch databases" });
  }
});

app.get("/collections/:databaseName", async (req, res) => {
  const { databaseName } = req.params;
  console.log("Fetching collections for:", databaseName);

  try {
    if (["admin", "local", "config"].includes(databaseName)) {
      return res.status(403).json({ error: "Database not allowed" });
    }

    const client = await connectDB();
    const db = client.db(databaseName);
    const collections = await db.listCollections().toArray();
    
    res.json({
      success: true,
      collections: collections.map(col => ({ name: col.name }))
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch collections" });
  }
});

app.get("/fields/:databaseName/:collectionName", async (req, res) => {
  const { databaseName, collectionName } = req.params;
  console.log("Fetching fields for:", databaseName, ".", collectionName);

  try {
    if (["admin", "local", "config"].includes(databaseName)) {
      return res.status(403).json({ error: "Database not allowed" });
    }

    const client = await connectDB();
    const db = client.db(databaseName);
    
    const sampleDoc = await db.collection(collectionName).findOne({}, { limit: 1 });
    
    if (!sampleDoc) {
      return res.json({
        success: true,
        fields: []
      });
    }
    
    const fields = Object.keys(sampleDoc).map(fieldName => ({
      value: fieldName,
      text: fieldName.charAt(0).toUpperCase() + fieldName.slice(1).replace(/([A-Z])/g, ' $1'),
      collection: collectionName
    }));
    
    res.json({
      success: true,
      fields: fields
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch fields" });
  }
});

app.get("/all-fields/:databaseName", async (req, res) => {
  const { databaseName } = req.params;
  console.log("Fetching all fields for database:", databaseName);

  try {
    if (["admin", "local", "config"].includes(databaseName)) {
      return res.status(403).json({ error: "Database not allowed" });
    }

    const client = await connectDB();
    const db = client.db(databaseName);
    
    const collections = await db.listCollections().toArray();
    
    const allFields = [];
    
    for (const collectionInfo of collections) {
      const collectionName = collectionInfo.name;
      try {
        const sampleDoc = await db.collection(collectionName).findOne({}, { limit: 1 });
        
        if (sampleDoc) {
          Object.keys(sampleDoc).forEach(fieldName => {
            allFields.push({
              value: fieldName,
              text: `${collectionName}.${fieldName}`, // Show collection prefix
              collection: collectionName
            });
          });
        }
      } catch (err) {
        console.warn(`Could not fetch fields from collection ${collectionName}:`, err.message);
        // Continue with other collections even if one fails
      }
    }
    
    // Remove duplicates based on field name
    const uniqueFields = [];
    const seenFields = new Set();
    
    allFields.forEach(field => {
      if (!seenFields.has(field.value)) {
        seenFields.add(field.value);
        uniqueFields.push(field);
      }
    });
    
    res.json({
      success: true,
      fields: uniqueFields
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch all fields" });
  }
});

// Define collection relationships for automatic join detection
const collectionRelationships = {
  customers: {
    _id: ['invoices.customer_id']
  },
  products: {
    _id: ['invoices.product_id'],
    category_id: ['categories._id']
  },
  categories: {
    _id: ['products.category_id', 'invoices.category_id']
  },
  invoices: {
    customer_id: ['customers._id'],
    product_id: ['products._id'],
    category_id: ['categories._id']
  }
};

// Function to automatically determine necessary joins based on filters
function determineJoins(filters) {
  const joins = [];
  const processedJoins = new Set();
  
  filters.forEach(filter => {
    const collection = filter.collection;
    
    // Check if this collection has relationships to other collections
    if (collectionRelationships[collection]) {
      const relationships = collectionRelationships[collection];
      
      for (const [localField, foreignRefs] of Object.entries(relationships)) {
        foreignRefs.forEach(foreignRef => {
          const [foreignCollection, foreignField] = foreignRef.split('.');
          
          // Create join if not already processed
          const joinKey = `${collection}-${localField}-${foreignCollection}-${foreignField}`;
          if (!processedJoins.has(joinKey)) {
            joins.push({
              from: foreignCollection,
              localField: localField,
              foreignField: foreignField,
              as: foreignCollection,
              unwind: false
            });
            processedJoins.add(joinKey);
          }
        });
      }
    }
  });
  
  return joins;
}

// Enhanced query handler with intelligent collection selection
app.post("/query", async (req, res) => {
  const config = req.body;

  try {
    if (!config.database || !config.filters) {
      return res.status(400).json({
        error: "database and filters are required"
      });
    }

    if (config.filters && !Array.isArray(config.filters)) {
      return res.status(400).json({ error: "filters must be an array" });
    }

    if (["admin", "local", "config"].includes(config.database)) {
      return res.status(403).json({ error: "Database not allowed" });
    }

    const client = await connectDB();
    const db = client.db(config.database);

    // Analyze filters to determine optimal starting collection
    const filterAnalysis = analyzeFiltersForCollection(config.filters);
    const startCollection = filterAnalysis.recommendedCollection || 'invoices';
    
    console.log(`Starting query from collection: ${startCollection}`);
    console.log(`Filter analysis:`, filterAnalysis);

    let pipeline = [];
    
    // Build intelligent joins based on starting collection
    const joins = buildIntelligentJoins(startCollection, config.filters, filterAnalysis);
    
    // Add the joins to the pipeline
    joins.forEach(j => {
      pipeline.push({
        $lookup: {
          from: j.from,
          localField: j.localField,
          foreignField: j.foreignField,
          as: j.as
        }
      });

      if (j.unwind !== false) {
        pipeline.push({ $unwind: `$${j.as}` });
      }
    });

    if (config.filters?.length) {
      try {
        // Enhanced filter processing with nested field support
        const enhancedFilters = config.filters.map(f => {
          // Handle nested field paths (e.g., customer.name, product.name)
          let adjustedField = f.field;
          
          // Map common nested fields to their correct paths
          const fieldMappings = {
            'customer_name': 'customer.name',
            'product_name': 'product.name',
            'category_name': 'category.name',
            'customer_region': 'customer.region',
            'customer_zone': 'customer.zone'
          };
          
          if (fieldMappings[f.field]) {
            adjustedField = fieldMappings[f.field];
          }
          
          // Respect the collection specified in the filter and handle cross-collection fields properly
          if (f.collection === 'customers' && startCollection !== 'customers') {
            if (f.field === 'name') adjustedField = 'customer.name';
            else if (f.field === 'region') adjustedField = 'customer.region';
            else if (f.field === 'zone') adjustedField = 'customer.zone';
            else if (f.field === 'email') adjustedField = 'customer.email';
            else if (f.field === 'phone') adjustedField = 'customer.phone';
          } else if (f.collection === 'products' && startCollection !== 'products') {
            if (f.field === 'name') {
              // When starting from customers and accessing products, the join creates invoices.product structure
              if (startCollection === 'customers') adjustedField = 'invoices.product.name';
              else adjustedField = 'product.name';
            }
            else if (f.field === 'price') {
              if (startCollection === 'customers') adjustedField = 'invoices.product.price';
              else adjustedField = 'product.price';
            }
          } else if (f.collection === 'categories' && startCollection !== 'categories') {
            if (f.field === 'name') {
              if (startCollection === 'customers') adjustedField = 'invoices.category.name';
              else adjustedField = 'category.name';
            }
          } else if (f.collection === 'invoices' && startCollection !== 'invoices') {
            if (f.field === 'invoice_date') adjustedField = 'invoices.invoice_date';
            else if (f.field === 'total_amount') adjustedField = 'invoices.total_amount';
            else if (f.field === 'quantity') adjustedField = 'invoices.quantity';
            else if (f.field === 'product_id') adjustedField = 'invoices.product_id';
            else if (f.field === 'category_id') adjustedField = 'invoices.category_id';
          }
          
          return {
            ...f,
            field: adjustedField
          };
        });
        
        const simplifiedFilters = enhancedFilters.map(f => ({
          field: f.field,
          operator: f.operator,
          value: f.value
        }));
        
        pipeline.push({ $match: buildMatch(simplifiedFilters) });
      } catch (e) {
        return res.status(400).json({ error: e.message });
      }
    }

    if (config.group) {
      let groupStage = { _id: `$${config.group.by}` };

      config.group.aggregates.forEach(a => {
        groupStage[a.as] = { [a.op]: `$${a.field}` };
      });

      pipeline.push({ $group: groupStage });
    }

    if (config.having) pipeline.push({ $match: config.having });

    if (config.sort) pipeline.push({ $sort: config.sort });
    if (config.limit) pipeline.push({ $limit: config.limit });

    const data = await db
      .collection(startCollection)
      .aggregate(pipeline, { allowDiskUse: true })
      .toArray();

    res.json({
      success: true,
      pipeline,
      count: data.length,
      data,
      debug: {
        startCollection,
        joins,
        filterAnalysis
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Function to analyze filters and recommend starting collection
function analyzeFiltersForCollection(filters) {
  // Check if multiple collections are explicitly specified
  const explicitCollections = filters.map(f => f.collection).filter(c => c);
  const uniqueExplicitCollections = [...new Set(explicitCollections)];
  
  // If multiple different collections are specified, start from invoices (central collection)
  if (uniqueExplicitCollections.length > 1) {
    return {
      recommendedCollection: 'invoices',
      collectionCounts: {},
      filterDistribution: filters.map(f => ({
        field: f.field,
        collection: f.collection || 'invoices'
      }))
    };
  }
  
  // If only one collection is specified, use that as starting collection
  if (uniqueExplicitCollections.length === 1) {
    return {
      recommendedCollection: uniqueExplicitCollections[0],
      collectionCounts: {},
      filterDistribution: filters.map(f => ({
        field: f.field,
        collection: f.collection || 'invoices'
      }))
    };
  }
    
  const fieldLocations = {
    // Fields in customers collection
    'region': 'customers',
    'zone': 'customers',
    'customer_name': 'customers', 
    'email': 'customers',
    'phone': 'customers',
      
    // Fields in invoices collection  
    'invoice_date': 'invoices',
    'total_amount': 'invoices',
    'quantity': 'invoices',
      
    // Fields in products collection
    'price': 'products',
    'name': 'products',
    'product_name': 'products',
      
    // Fields in categories collection
    'category_name': 'categories'
  };
    
  const collectionCounts = {};
    
  filters.forEach(filter => {
    const collection = fieldLocations[filter.field] || 'invoices';
    collectionCounts[collection] = (collectionCounts[collection] || 0) + 1;
  });
    
  // Find collection with most filters
  let recommendedCollection = 'invoices';
  let maxCount = 0;
    
  // Priority order: invoices > customers > products > categories
  const priorityOrder = ['invoices', 'customers', 'products', 'categories'];
    
  for (const collection of priorityOrder) {
    const count = collectionCounts[collection] || 0;
    if (count > 0 && count >= maxCount) {
      maxCount = count;
      recommendedCollection = collection;
    }
  }
    
  // Special case: if we have mixed collections, prefer invoices as it connects to all
  const hasInvoicesFilter = collectionCounts['invoices'] > 0;
  const hasCustomerFilter = collectionCounts['customers'] > 0;
  const hasProductFilter = collectionCounts['products'] > 0;
  const hasCategoryFilter = collectionCounts['categories'] > 0;
    
  if ((hasInvoicesFilter && hasCustomerFilter) || 
      (hasInvoicesFilter && hasProductFilter) ||
      (hasInvoicesFilter && hasCategoryFilter) ||
      (hasCustomerFilter && hasProductFilter) ||
      (hasCustomerFilter && hasCategoryFilter) ||
      (hasProductFilter && hasCategoryFilter)) {
    recommendedCollection = 'invoices'; // Start from invoices to join both ways
  }
    
  return {
    recommendedCollection,
    collectionCounts,
    filterDistribution: filters.map(f => ({
      field: f.field,
      collection: fieldLocations[f.field] || 'invoices'
    }))
  };
}

// Function to build intelligent joins based on starting collection and filter requirements
function buildIntelligentJoins(startCollection, filters, filterAnalysis) {
  const joins = [];
  
  // Check if we need to access products or categories
  const needsProducts = filters.some(f => f.collection === 'products');
  const needsCategories = filters.some(f => f.collection === 'categories');
  
  // Simple, proven relationships
  if (startCollection === 'invoices') {
    // From invoices, we can join to customers, products, and categories
    joins.push(
      { from: 'customers', localField: 'customer_id', foreignField: '_id', as: 'customer' },
      { from: 'products', localField: 'product_id', foreignField: '_id', as: 'product' },
      { from: 'categories', localField: 'category_id', foreignField: '_id', as: 'category' }
    );
  } else if (startCollection === 'customers') {
    // For customers with cross-collection needs, it's better to start from invoices
    // So let's handle this case by forcing the collection choice in the analysis
    // Or create the proper join chain: customers -> invoices -> products/categories
    
    // First join customers to invoices
    joins.push(
      { from: 'invoices', localField: '_id', foreignField: 'customer_id', as: 'invoices', unwind: false }
    );
    
    // The issue is that we can't do direct lookups from array elements in a single stage.
    // We need to reconsider the approach.
    // For now, let's not add the product/category joins here to avoid the error.
    // Instead, the system should be designed to start from invoices when multiple collections are involved.
  } else if (startCollection === 'products') {
    // From products, join to invoices and categories
    joins.push(
      { from: 'invoices', localField: '_id', foreignField: 'product_id', as: 'invoices', unwind: false },
      { from: 'categories', localField: 'category_id', foreignField: '_id', as: 'category' }
    );
  }
  
  return joins;
}

app.listen(3000, () =>
  console.log("Dashboard running at http://localhost:3000")
);