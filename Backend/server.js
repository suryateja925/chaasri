const express = require('express')
const cors = require('cors')
const fs = require('fs')
const path = require('path')
const jwt = require('jsonwebtoken')
const helmet = require('helmet')
const mongoose = require('mongoose')
const connectDatabase = require('./config/database')

require('dotenv').config({ path: path.join(__dirname, '.env') })

const app = express()
const PORT = process.env.PORT === undefined ? 5000 : Number(process.env.PORT)
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535')
}
const productsFile = path.join(__dirname, 'products.json')
const jwtSecret = process.env.ADMIN_JWT_SECRET
const adminUsername = process.env.ADMIN_USERNAME
const adminPassword = process.env.ADMIN_PASSWORD
const allowedOrigins = (process.env.CLIENT_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

app.use(helmet())
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true)
    return callback(new Error(`Origin ${origin} is not allowed by CORS`))
  },
}))
app.use(express.json({ limit: '1mb' }))

function requireAdmin(req, res, next) {
  if (!jwtSecret) return res.status(503).json({ error: 'Admin authentication is not configured' })
  const token = req.headers.authorization?.replace('Bearer ', '')
  try {
    req.admin = jwt.verify(token, jwtSecret)
    next()
  } catch {
    res.status(401).json({ error: 'Admin authentication required' })
  }
}

function readProducts() {
  return JSON.parse(fs.readFileSync(productsFile, 'utf8'))
}

function saveProducts(products) {
  fs.writeFileSync(productsFile, `${JSON.stringify(products, null, 2)}\n`)
}

app.get('/', (_req, res) => {
  res.json({ name: 'CHAASRI Store API', status: 'ok' })
})

app.get('/api/health', (_req, res) => {
  const connected = mongoose.connection.readyState === 1
  res.status(connected ? 200 : 503).json({
    status: connected ? 'ok' : 'database unavailable',
    database: connected ? 'connected' : 'disconnected',
  })
})

app.get('/api/products', (req, res) => {
  const products = readProducts()
  const category = req.query.category
  const search = String(req.query.search || '').toLowerCase()
  const filtered = products.filter((product) => {
    const matchesCategory = !category || category === 'All' || product.category === category
    const matchesSearch = !search || `${product.name} ${product.description} ${product.category}`.toLowerCase().includes(search)
    return matchesCategory && matchesSearch
  })
  res.json(filtered)
})

app.post('/api/admin/login', (req, res) => {
  if (!jwtSecret || !adminUsername || !adminPassword) {
    return res.status(503).json({ error: 'Admin authentication is not configured' })
  }
  const { username, password } = req.body
  if (username !== adminUsername || password !== adminPassword) {
    return res.status(401).json({ error: 'Invalid owner credentials' })
  }
  const token = jwt.sign({ username, role: 'owner' }, jwtSecret, { expiresIn: '8h' })
  res.json({ token, user: { username, role: 'owner' } })
})

app.post('/api/products', requireAdmin, (req, res) => {
  const { name, category, price, stock, image, description, badge } = req.body
  if (!name || !category || price === undefined || stock === undefined || !description) {
    return res.status(400).json({ error: 'name, category, price, stock, and description are required' })
  }

  const products = readProducts()
  const product = {
    id: Date.now(),
    name: String(name).trim(),
    category: String(category).trim(),
    price: Number(price),
    stock: Number(stock),
    image: image || 'https://images.unsplash.com/photo-1513475382585-d06e58bcb0e0?auto=format&fit=crop&w=900&q=85',
    description: String(description).trim(),
    badge: badge || 'New arrival',
    createdAt: new Date().toISOString(),
  }

  if (Number.isNaN(product.price) || product.price < 0 || Number.isNaN(product.stock) || product.stock < 0) {
    return res.status(400).json({ error: 'price and stock must be valid positive numbers' })
  }

  products.unshift(product)
  saveProducts(products)
  res.status(201).json(product)
})

app.patch('/api/products/:id', requireAdmin, (req, res) => {
  const products = readProducts()
  const index = products.findIndex((product) => String(product.id) === req.params.id)
  if (index === -1) return res.status(404).json({ error: 'Product not found' })
  products[index] = { ...products[index], ...req.body, id: products[index].id }
  saveProducts(products)
  res.json(products[index])
})

app.delete('/api/products/:id', requireAdmin, (req, res) => {
  const products = readProducts()
  const nextProducts = products.filter((product) => String(product.id) !== req.params.id)
  if (nextProducts.length === products.length) return res.status(404).json({ error: 'Product not found' })
  saveProducts(nextProducts)
  res.status(204).send()
})

async function startServer() {
  await connectDatabase()
  const server = app.listen(PORT, () => console.log(`CHAASRI API running on port ${PORT}`))

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      server.close(async () => {
        await mongoose.disconnect()
        process.exit(0)
      })
    })
  }
}

startServer().catch(async (error) => {
  console.error('Could not start the CHAASRI API:', error.message)
  await mongoose.disconnect()
  process.exitCode = 1
})
