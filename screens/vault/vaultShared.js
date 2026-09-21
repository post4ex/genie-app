import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity, Platform } from 'react-native';
import { COLORS } from '../../styles/theme';
import { fmtDate } from '../../utils/formatIST';

export const money = (value) => {
  const n = Number(value) || 0;
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export const moneySigned = (value) => {
  const n = Number(value) || 0;
  return `${n < 0 ? '-' : ''}${money(Math.abs(n))}`;
};

export const formatDate = (val) => {
  if (!val) return '—';
  try {
    return fmtDate(val, 'display');
  } catch {
    return String(val).slice(0, 10);
  }
};

export const ACC_TYPE_LABEL = {
  bank: 'Bank',
  cash: 'Cash',
  receivable: 'Receivable',
  control: 'Control',
  operating_revenue: 'Revenue',
  other_revenue: 'Other Revenue',
  direct_expense: 'Direct Expense',
  operating_expense: 'Operating Expense',
  overhead_expense: 'Overhead Expense',
  other_expense: 'Other Expense',
  payable: 'Payable',
  current_asset: 'Current Asset',
  inventory: 'Inventory',
  non_current_asset: 'Non Current Asset',
  contra_asset: 'Contra Asset',
  non_current_liability: 'Non Current Liability',
  current_liability: 'Current Liability',
  fixed_asset: 'Fixed Asset',
  liability: 'Liability',
  equity: 'Equity',
};

export const vaultSharedStyles = StyleSheet.create({
  detailBody: {
    paddingBottom: 24,
  },
  detailHeading: {
    color: '#0f172a',
    fontSize: 19,
    fontWeight: '900',
    marginBottom: 4,
    letterSpacing: -0.3,
  },
  detailDescription: {
    color: '#64748b',
    fontSize: 11,
    lineHeight: 17,
    marginBottom: 10,
  },
  metricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginVertical: 10,
  },
  metric: {
    minWidth: 120,
    flex: 1,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  metricValue: {
    fontSize: 16,
    fontWeight: '900',
    marginBottom: 2,
  },
  metricLabel: {
    color: '#64748b',
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  pairCard: {
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    paddingHorizontal: 14,
    marginTop: 10,
  },
  detailPair: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#eef2f7',
  },
  detailKey: {
    color: '#64748b',
    fontSize: 11,
    fontWeight: '700',
    flex: 1,
  },
  detailValue: {
    color: '#0f172a',
    fontSize: 12,
    flex: 2,
    textAlign: 'right',
    fontWeight: '600',
  },
  trailingRight: {
    alignItems: 'flex-end',
    marginLeft: 8,
  },
  amountText: {
    color: '#0f172a',
    fontWeight: '900',
    fontSize: 12,
  },
  amountMuted: {
    color: '#94a3b8',
    fontSize: 10,
    marginTop: 2,
    fontWeight: '600',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    marginTop: 12,
  },
  actionBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '800',
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1e293b',
  },
  emptyText: {
    color: '#94a3b8',
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 18,
  },
});
