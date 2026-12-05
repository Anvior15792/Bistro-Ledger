-- ============================================================================
-- Restaurant Order Management System — MySQL 8.0 Relational Schema
-- ============================================================================

CREATE DATABASE IF NOT EXISTS bistro_ledger_live
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE bistro_ledger_live;

-- 1. Customers
CREATE TABLE customers (
  customer_id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  phone VARCHAR(30) NOT NULL UNIQUE,
  email VARCHAR(160) NULL,
  loyalty_tier ENUM('Regular', 'Silver', 'Gold', 'VIP') NOT NULL DEFAULT 'Regular',
  notes TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. Menu Items
CREATE TABLE menu_items (
  item_id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(140) NOT NULL,
  category ENUM('Appetizers', 'Mains', 'Sides', 'Desserts', 'Beverages') NOT NULL,
  description TEXT NOT NULL,
  price DECIMAL(10, 2) NOT NULL CHECK (price >= 0),
  prep_time_mins INT NOT NULL DEFAULT 15 CHECK (prep_time_mins > 0),
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  dietary_tag ENUM('Standard', 'Vegetarian', 'Vegan', 'Gluten-Free', 'Chef Special') NOT NULL DEFAULT 'Standard',
  image_url VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_menu_category (category),
  INDEX idx_menu_available (is_available)
);

-- 3. Dining Tables
CREATE TABLE dining_tables (
  table_id INT AUTO_INCREMENT PRIMARY KEY,
  table_number VARCHAR(20) NOT NULL UNIQUE,
  capacity INT NOT NULL CHECK (capacity > 0),
  section ENUM('Main Hall', 'Window', 'Patio', 'Private Lounge') NOT NULL DEFAULT 'Main Hall',
  status ENUM('Available', 'Occupied', 'Reserved') NOT NULL DEFAULT 'Available'
);

-- 4. Table Reservations
CREATE TABLE table_reservations (
  reservation_id INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT NOT NULL,
  table_id INT NOT NULL,
  reservation_date DATE NOT NULL,
  time_slot VARCHAR(10) NOT NULL,
  party_size INT NOT NULL CHECK (party_size > 0),
  status ENUM('Confirmed', 'Seated', 'Completed', 'Cancelled') NOT NULL DEFAULT 'Confirmed',
  special_requests TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_reservation_customer FOREIGN KEY (customer_id)
    REFERENCES customers(customer_id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_reservation_table FOREIGN KEY (table_id)
    REFERENCES dining_tables(table_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_reservation_date (reservation_date, time_slot)
);

-- 5. Orders
CREATE TABLE orders (
  order_id INT AUTO_INCREMENT PRIMARY KEY,
  order_number VARCHAR(32) NOT NULL UNIQUE,
  customer_id INT NULL,
  table_id INT NULL,
  order_type ENUM('Dine-In', 'Takeout', 'Delivery') NOT NULL DEFAULT 'Dine-In',
  status ENUM('Pending', 'Preparing', 'Served', 'Completed', 'Cancelled') NOT NULL DEFAULT 'Pending',
  subtotal DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  tax_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  discount_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  total_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  notes TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_order_customer FOREIGN KEY (customer_id)
    REFERENCES customers(customer_id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_order_table FOREIGN KEY (table_id)
    REFERENCES dining_tables(table_id) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_orders_status (status),
  INDEX idx_orders_created (created_at)
);

-- 6. Order Items (Junction Table: Orders <-> Menu Items)
CREATE TABLE order_items (
  order_item_id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  item_id INT NOT NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price DECIMAL(10, 2) NOT NULL CHECK (unit_price >= 0),
  line_total DECIMAL(10, 2) NOT NULL CHECK (line_total >= 0),
  special_note VARCHAR(255) NULL,
  CONSTRAINT fk_order_item_order FOREIGN KEY (order_id)
    REFERENCES orders(order_id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_order_item_menu FOREIGN KEY (item_id)
    REFERENCES menu_items(item_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_order_items_order (order_id)
);

-- 7. Payments
CREATE TABLE payments (
  payment_id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL UNIQUE,
  amount_paid DECIMAL(10, 2) NOT NULL CHECK (amount_paid >= 0),
  tip_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00 CHECK (tip_amount >= 0),
  payment_method ENUM('Card', 'Cash', 'Digital Wallet', 'Split') NOT NULL,
  payment_status ENUM('Paid', 'Refunded') NOT NULL DEFAULT 'Paid',
  transaction_ref VARCHAR(64) NOT NULL UNIQUE,
  paid_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_payment_order FOREIGN KEY (order_id)
    REFERENCES orders(order_id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_payments_paid_at (paid_at)
);

-- 8. Ingredients Inventory (Additive for Bistro AI Inventory Intelligence)
CREATE TABLE IF NOT EXISTS ingredients (
  ingredient_id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  unit VARCHAR(32) NOT NULL DEFAULT 'kg',
  quantity_available DECIMAL(10, 2) NOT NULL DEFAULT 0.00 CHECK (quantity_available >= 0),
  reorder_level DECIMAL(10, 2) NOT NULL DEFAULT 5.00 CHECK (reorder_level >= 0),
  recommended_restock_qty DECIMAL(10, 2) NOT NULL DEFAULT 15.00 CHECK (recommended_restock_qty >= 0),
  supplier_name VARCHAR(120) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 9. Menu Item <-> Ingredient Mapping
CREATE TABLE IF NOT EXISTS menu_item_ingredients (
  id INT AUTO_INCREMENT PRIMARY KEY,
  item_id INT NOT NULL,
  ingredient_id INT NOT NULL,
  qty_per_serving DECIMAL(10, 2) NOT NULL DEFAULT 0.25,
  UNIQUE KEY uq_item_ingredient (item_id, ingredient_id),
  CONSTRAINT fk_mii_menu FOREIGN KEY (item_id)
    REFERENCES menu_items(item_id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_mii_ingredient FOREIGN KEY (ingredient_id)
    REFERENCES ingredients(ingredient_id) ON DELETE CASCADE ON UPDATE CASCADE
);
