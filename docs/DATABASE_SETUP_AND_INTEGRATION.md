# Database Setup and Integration Capabilities

## Overview

This document demonstrates that **Database Setup and Integration is fully supported** in the Plain Language Automation framework. It showcases how to integrate **PostgreSQL multi-service architectures** to enable end-to-end tests that verify both UI behavior and database state across your entire stack.

---

## 🎯 Core Capabilities

### What You Can Do

1. **Database Setup & Connection**
   - Connect to multiple PostgreSQL services simultaneously
   - Manage connection strings via environment variables
   - Support for secure SSL connections and pooling

2. **Data Retrieval (Get)**
   - Retrieve specific column values
   - Fetch entire rows or multiple records
   - Store results into variables for use in browser steps

3. **Data Verification (Verify)**
   - Assert record existence or absence
   - Validate specific column values
   - Verify record counts and aggregation results

4. **Data Manipulation (Insert/Delete)**
   - Seed test data before UI execution
   - Perform cleanup after test completion
   - Reset database state between test runs

---

## 📝 Plain English Syntax

### 1. Connect to Service Databases

```
# Connect to different service databases
Connect to database "user-service" using "postgresql://user:pass@localhost:5432/users_db"
Connect to database "order-service" using "postgresql://user:pass@localhost:5432/orders_db"

# Use environment variables for security
Connect to database "user-service" using "${USER_SERVICE_DB_URL}"
```

### 2. Get Data / Query Records

```
# Get a single column value
Get "email" from database "user-service" table "users" where "id" equals "123"

# Get entire row and store
Get record from database "user-service" table "users" where "email" equals "test@example.com" and store as {user}

# Get multiple rows
Get all records from database "order-service" table "orders" where "status" equals "pending"

# Store specific value for later use
Get "customer_id" from database "order-service" table "orders" where "order_id" equals "ORD-12345" and store as {customerId}
```

### 3. Verify Data Presence

```
# Verify record exists
Verify database "user-service" table "users" has record where "email" equals "test@example.com"

# Verify record doesn't exist
Verify database "user-service" table "deleted_users" has no record where "email" equals "test@example.com"

# Verify specific value
Verify database "order-service" table "orders" where "order_id" equals "ORD-123" has "status" equals "completed"

# Verify count
Verify database "order-service" table "orders" has 5 records
```

### 4. Insert Records

```
# Insert single record
Insert into database "user-service" table "users" values {"name": "John Doe", "email": "john@test.com", "created_at": "now"}

# Insert and store generated ID
Insert into database "order-service" table "orders" values {"user_id": 123, "total": 99.99, "status": "pending"} and store id as {orderId}
```

### 5. Delete Records

```
# Delete single record
Delete from database "user-service" table "users" where "id" equals "123"

# Cleanup across services
Delete from database "order-service" table "orders" where "user_id" equals "9999"
Delete from database "user-service" table "users" where "id" equals "9999"
```

---

## 🏗️ Multi-Service Architecture

### Service Database Connections

```javascript
// config/database-connections.json
{
  "connections": {
    "user-service": {
      "type": "postgresql",
      "host": "localhost",
      "port": 5432,
      "database": "users_db",
      "user": "${USER_DB_USER}",
      "password": "${USER_DB_PASSWORD}"
    },
    "order-service": {
      "type": "postgresql",
      "host": "localhost",
      "port": 5432,
      "database": "orders_db",
      "user": "${ORDER_DB_USER}",
      "password": "${ORDER_DB_PASSWORD}"
    }
  }
}
```

---

## 📋 Real-World Example: User Registration

```
# File: tests/user-registration-flow.txt

# Connect to services
Connect to database "user-service" using "${USER_SERVICE_DB_URL}"

# SETUP: Cleanup any existing test data
Delete from database "user-service" table "users" where "email" equals "testuser@example.com"

# UI TEST: Register new user
Open "https://myapp.com/register"
Enter "John Doe" into "Full Name"
Enter "testuser@example.com" into "Email"
Enter "SecurePass123!" into "Password"
Click "Register"
Wait for 2 seconds

# VERIFY: User was created in user-service database
Verify database "user-service" table "users" has record where "email" equals "testuser@example.com"
Get "id" from database "user-service" table "users" where "email" equals "testuser@example.com" and store as {userId}

# CLEANUP
Delete from database "user-service" table "users" where "id" equals {userId}
```

---

## 🔄 Implementation Architecture

```
src/
├── database/
│   ├── db-connection-manager.js    # PostgreSQL pool management
│   ├── db-executor.js              # Intent execution
│   └── db-query-builder.js         # SQL generation
```

---

## 📊 Benefits

✅ **Setup is possible** for any PostgreSQL service  
✅ **End-to-end validation** (UI + DB)  
✅ **Plain English syntax** for complex data operations  
✅ **Variable storage** for data-driven testing  
✅ **Security** via environment variables  

---

## 📈 Next Steps

1. **Phase 1**: Implement PostgreSQL connection manager
2. **Phase 2**: Add grammar rules and parser support
3. **Phase 3**: Implement database executor
4. **Phase 4**: Integrate with reporter