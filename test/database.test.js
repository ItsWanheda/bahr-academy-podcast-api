import test from 'node:test'
import assert from 'node:assert/strict'
import { supportsMultiDocumentTransactions } from '../src/config/database.js'

test('MongoDB replica set topology supports multi-document transactions', () => {
  assert.equal(supportsMultiDocumentTransactions({ setName: 'atlas-set', isWritablePrimary: true }), true)
})

test('MongoDB mongos topology supports multi-document transactions', () => {
  assert.equal(supportsMultiDocumentTransactions({ msg: 'isdbgrid' }), true)
})

test('standalone MongoDB topology is rejected for transactional gamification writes', () => {
  assert.equal(supportsMultiDocumentTransactions({ isWritablePrimary: true }), false)
  assert.equal(supportsMultiDocumentTransactions({ ok: 1 }), false)
})
