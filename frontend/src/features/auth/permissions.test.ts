import { describe, expect, it } from 'vitest'

import { can } from './permissions'

/**
 * UI gate only — the API stays authoritative. This suite pins the exact role
 * matrix; backend/tests/test_rbac_parity_unit.py parses this file and fails if
 * the two maps ever drift.
 */

describe('can', () => {
  it('lets admin do everything, including unknown permissions', () => {
    expect(can('admin', 'quotation.write')).toBe(true)
    expect(can('admin', 'billing.approve')).toBe(true)
    expect(can('admin', 'future.permission')).toBe(true)
  })

  it('denies unknown or missing roles', () => {
    expect(can(null, 'client.read')).toBe(false)
    expect(can(undefined, 'client.read')).toBe(false)
    expect(can('', 'client.read')).toBe(false)
    expect(can('superuser', 'client.read')).toBe(false)
  })

  it('grants sales_estimator quotation work but not billing writes', () => {
    expect(can('sales_estimator', 'quotation.write')).toBe(true)
    expect(can('sales_estimator', 'quotation.issue')).toBe(true)
    expect(can('sales_estimator', 'billing.read')).toBe(true)
    expect(can('sales_estimator', 'billing.write')).toBe(false)
    expect(can('sales_estimator', 'payment.write')).toBe(false)
  })

  it('keeps engineers out of commercial writes', () => {
    expect(can('engineer', 'bom.write')).toBe(true)
    expect(can('engineer', 'certificate.write')).toBe(true)
    expect(can('engineer', 'quotation.write')).toBe(false)
    expect(can('engineer', 'project.write')).toBe(false)
    expect(can('engineer', 'billing.write')).toBe(false)
  })

  it('gives project managers certificates and billing, not approvals', () => {
    expect(can('project_manager', 'certificate.issue')).toBe(true)
    expect(can('project_manager', 'billing.issue')).toBe(true)
    expect(can('project_manager', 'billing.approve')).toBe(false)
    expect(can('project_manager', 'quotation.write')).toBe(false)
  })

  it('gives finance approvals and payments, not quotations', () => {
    expect(can('finance', 'billing.approve')).toBe(true)
    expect(can('finance', 'payment.write')).toBe(true)
    expect(can('finance', 'billing.write')).toBe(true)
    expect(can('finance', 'quotation.write')).toBe(false)
    expect(can('finance', 'bom.write')).toBe(false)
  })

  it('restricts fabricators to reads', () => {
    expect(can('fabricator', 'client.read')).toBe(true)
    expect(can('fabricator', 'dashboard.read')).toBe(true)
    expect(can('fabricator', 'bom.read')).toBe(true)
    expect(can('fabricator', 'media.upload')).toBe(false)
    expect(can('fabricator', 'client.write')).toBe(false)
    expect(can('fabricator', 'project.write')).toBe(false)
  })
})
