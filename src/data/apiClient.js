import { LocalStorageAdapter } from './storage/localStorageAdapter.js';
import { createAuditRepository } from './repositories/auditRepository.js';
import { createAuthRepository } from './repositories/authRepository.js';
import { createProductRepository } from './repositories/productRepository.js';
import { createCustomerRepository } from './repositories/customerRepository.js';
import { createMemberRepository } from './repositories/memberRepository.js';
import { createOrderRepository } from './repositories/orderRepository.js';
import { createExpenseRepository } from './repositories/expenseRepository.js';
import { createMachineRepository } from './repositories/machineRepository.js';
import { createSettingsRepository } from './repositories/settingsRepository.js';
import { createQueueRepository } from './repositories/queueRepository.js';

/**
 * Single data-access facade with centralized RBAC & Security Audit Trail.
 * To migrate to Capacitor SQLite (SQLCipher) or a remote Backend REST API,
 * swap the adapter or repository implementations here.
 */
export const storageAdapter = new LocalStorageAdapter();
const auditRepo = createAuditRepository(storageAdapter);
const authRepo = createAuthRepository(storageAdapter, auditRepo);

export const apiClient = Object.freeze({
  audit: {
    async list(limit = 50) {
      authRepo.assertAuthorized('admin');
      return auditRepo.list(limit);
    },
  },
  auth: authRepo,
  products: createProductRepository(storageAdapter, authRepo, auditRepo),
  customers: createCustomerRepository(storageAdapter, authRepo, auditRepo),
  members: createMemberRepository(storageAdapter, authRepo, auditRepo),
  orders: createOrderRepository(storageAdapter, authRepo, auditRepo),
  expenses: createExpenseRepository(storageAdapter, authRepo, auditRepo),
  machines: createMachineRepository(storageAdapter),
  settings: createSettingsRepository(storageAdapter, authRepo, auditRepo),
  queue: createQueueRepository(storageAdapter),
});
