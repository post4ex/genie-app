import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Linking, StyleSheet, Text, View,
} from 'react-native';
import Button from '../../components/Button';
import GradientText from '../../components/GradientText';
import ListItem from '../../components/ListItem';
import TallyPrintBar from '../../components/TallyPrintBar';
import { buildTallyStatementHtml } from '../../utils/tallyPrint';
import { money, formatDate, vaultSharedStyles } from './vaultShared';

const formatDrCr = (val) => {
  const n = Number(val || 0);
  if (Math.abs(n) < 0.005) return '₹0.00';
  return `${money(Math.abs(n))} ${n >= 0 ? 'Dr' : 'Cr'}`;
};

export function EmployeesRow({ item, isSelected, onSelect }) {
  const name = item.STAFF_NAME || item.name || item.STAFF_CODE || 'Staff';
  const code = item.STAFF_CODE || item.code || '';
  const st = String(item.STATUS || 'ACTIVE').toUpperCase();
  const bal = Number(item.closing_balance ?? item.balance ?? 0);

  return (
    <ListItem
      key={`emp-${code || name}`}
      title={name}
      subtitle={[
        `${code}${item.ROLE ? ` · ${item.ROLE}` : ''}`,
        [item.BRANCH, item.DEPARTMENT, item.MOBILE].filter(Boolean).join(' · '),
      ].filter(Boolean)}
      status={st === 'ACTIVE' ? 'active' : 'pending'}
      trailing={(
        <View style={vaultSharedStyles.trailingRight}>
          {Math.abs(bal) >= 0.005 ? (
            <Text style={[vaultSharedStyles.amountText, { color: bal >= 0 ? '#dc2626' : '#16a34a' }]}>
              {formatDrCr(bal)}
            </Text>
          ) : (
            <Text style={[vaultSharedStyles.amountText, { color: '#475569' }]}>{st}</Text>
          )}
          <Text style={vaultSharedStyles.amountMuted}>{item.DEPARTMENT || 'Staff'}</Text>
        </View>
      )}
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function EmployeesDetail({ item, branch, apiCall }) {
  const [liveBal, setLiveBal] = useState(null);
  const [loadingBal, setLoadingBal] = useState(false);

  const code = String(item.STAFF_CODE || item.code || '').trim();
  const name = item.STAFF_NAME || item.name || code || 'Employee';
  const mobile = String(item.MOBILE || item.PHONE || '').trim();
  const email = String(item.EMAIL || '').trim();

  useEffect(() => {
    let cancelled = false;
    if (code && apiCall) {
      setLoadingBal(true);
      apiCall(`/api/ledger/balances/entity/${encodeURIComponent(code)}`)
        .then((res) => {
          if (!cancelled) setLiveBal(res);
        })
        .catch(() => {
          if (!cancelled) setLiveBal(null);
        })
        .finally(() => {
          if (!cancelled) setLoadingBal(false);
        });
    }
    return () => { cancelled = true; };
  }, [code]);

  const closing = liveBal?.closing_balance != null
    ? Number(liveBal.closing_balance)
    : Number(item.closing_balance ?? item.balance ?? 0);
  const advGiven = Number(liveBal?.total_debit ?? item.advances_given ?? 0);
  const recovered = Number(liveBal?.total_credit ?? item.settled_or_recovered ?? 0);

  const openTel = () => mobile && Linking.openURL(`tel:${mobile}`).catch(() => {});
  const openWa = () => {
    const digits = mobile.replace(/\D/g, '');
    if (!digits) return;
    const phone = digits.length === 10 ? `91${digits}` : digits;
    Linking.openURL(`https://wa.me/${phone}`).catch(() => {});
  };
  const openMail = () => email && Linking.openURL(`mailto:${email}`).catch(() => {});

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>{name}</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        {code} · {item.ROLE || 'STAFF'} · {item.BRANCH || branch || 'All'} · {item.STATUS || 'ACTIVE'}
      </Text>

      {(mobile || email) ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, marginBottom: 4 }}>
          {mobile ? (
            <Button variant="secondary" size="sm" icon="phone" label="Call" onPress={openTel} style={{ flex: 1, minWidth: 80 }} />
          ) : null}
          {mobile ? (
            <Button variant="secondary" size="sm" icon="whatsapp" label="WhatsApp" onPress={openWa} style={{ flex: 1, minWidth: 96 }} />
          ) : null}
          {email ? (
            <Button variant="secondary" size="sm" icon="envelope" label="Email" onPress={openMail} style={{ flex: 1, minWidth: 80 }} />
          ) : null}
        </View>
      ) : null}

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: closing >= 0 ? '#fef2f2' : '#f0fdf4' }]}>
          <GradientText colors={closing >= 0 ? ['#dc2626', '#ef4444'] : ['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>
            {loadingBal ? '…' : formatDrCr(closing)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Staff Balance</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#eff6ff' }]}>
          <GradientText colors={['#2563eb', '#3b82f6']} style={vaultSharedStyles.metricValue}>
            {money(advGiven)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Advances (Dr)</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>
            {money(recovered)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Recovered (Cr)</Text>
        </View>
      </View>

      {loadingBal ? <ActivityIndicator size="small" color="#475569" style={{ marginTop: 8 }} /> : null}

      {/* Employment Details */}
      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Branch</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.BRANCH || branch || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Department</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.DEPARTMENT || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Role</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.ROLE || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Joined On</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.DATE_JOIN ? formatDate(item.DATE_JOIN) : '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Date of Birth</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.DATE_BIRTH ? formatDate(item.DATE_BIRTH) : '—'}</Text>
        </View>
        {item.DATE_LEAVE ? (
          <View style={vaultSharedStyles.detailPair}>
            <Text style={vaultSharedStyles.detailKey}>Relieved On</Text>
            <Text style={vaultSharedStyles.detailValue}>{formatDate(item.DATE_LEAVE)}</Text>
          </View>
        ) : null}
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Gender / Blood Group</Text>
          <Text style={vaultSharedStyles.detailValue}>{[item.GENDER, item.BLOOD_GROUP].filter(Boolean).join(' · ') || '—'}</Text>
        </View>
        {item.VEHICLE_NUM || item.DRIVING_LICENSE ? (
          <View style={vaultSharedStyles.detailPair}>
            <Text style={vaultSharedStyles.detailKey}>Vehicle / DL</Text>
            <Text style={vaultSharedStyles.detailValue}>{[item.VEHICLE_NUM, item.DRIVING_LICENSE].filter(Boolean).join(' · ')}</Text>
          </View>
        ) : null}
      </View>

      {/* Contact & Bank & KYC */}
      <View style={vaultSharedStyles.pairCard}>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Mobile</Text>
          <Text style={vaultSharedStyles.detailValue}>{mobile || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Email</Text>
          <Text style={vaultSharedStyles.detailValue}>{email || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Father / Emergency</Text>
          <Text style={vaultSharedStyles.detailValue}>{[item.FATHERS_NAME, item.EMERGENCY_CONTACT].filter(Boolean).join(' · ') || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Bank Name</Text>
          <Text style={vaultSharedStyles.detailValue}>{item.BANK_NAME || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Bank A/C & IFSC</Text>
          <Text style={vaultSharedStyles.detailValue}>{[item.BANK_AC, item.BANK_IFSC].filter(Boolean).join(' · ') || '—'}</Text>
        </View>
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>PAN / Aadhaar</Text>
          <Text style={vaultSharedStyles.detailValue}>{[item.PAN_NUM, item.ADHAR_NUM].filter(Boolean).join(' · ') || '—'}</Text>
        </View>
        {item.UAN || item.EPF_UID || item.ESI_UID ? (
          <View style={vaultSharedStyles.detailPair}>
            <Text style={vaultSharedStyles.detailKey}>UAN / EPF / ESI</Text>
            <Text style={vaultSharedStyles.detailValue}>{[item.UAN, item.EPF_UID, item.ESI_UID].filter(Boolean).join(' · ')}</Text>
          </View>
        ) : null}
        <View style={vaultSharedStyles.detailPair}>
          <Text style={vaultSharedStyles.detailKey}>Address</Text>
          <Text style={vaultSharedStyles.detailValue}>
            {[item.ADDRESS, item.CITY, item.STATE, item.PINCODE].filter(Boolean).join(', ') || '—'}
          </Text>
        </View>
      </View>

      <TallyPrintBar
        title={`Employee Profile - ${name}`}
        fileName={`employee_${code || 'profile'}.pdf`}
        buildHtml={() => buildTallyStatementHtml({
          title: 'EMPLOYEE LEDGER PROFILE',
          subtitle: `${name} (${code})`,
          metaPairs: [
            ['Name', name],
            ['Code', code],
            ['Role / Dept', `${item.ROLE || '—'} / ${item.DEPARTMENT || '—'}`],
            ['Branch', item.BRANCH || '—'],
            ['Mobile', mobile || '—'],
            ['PAN', item.PAN_NUM || '—'],
            ['Bank', [item.BANK_NAME, item.BANK_AC, item.BANK_IFSC].filter(Boolean).join(' · ') || '—'],
            ['Closing Balance', formatDrCr(closing)],
          ],
          columns: [
            { label: 'Particulars' },
            { label: 'Amount', align: 'right' },
          ],
          rows: [
            ['Total Advances / Debits', money(advGiven)],
            ['Recovered / Settled Credits', money(recovered)],
            ['Closing Staff Balance', formatDrCr(closing)],
          ],
        })}
      />
    </View>
  );
}

export function PayrollRow({ item, isSelected, onSelect }) {
  return (
    <ListItem
      title="Payroll Dashboard"
      subtitle={`${item.active || 0} active of ${item.totalStaff || 0} staff · Monthly Est: ${money(item.totalPayroll || 0)}`}
      status="active"
      onPress={onSelect}
      style={isSelected ? styles.listItemSelected : undefined}
    />
  );
}

export function PayrollDetail({ item }) {
  const staffList = Array.isArray(item.staff) ? item.staff : [];
  const branchStrength = useMemo(() => {
    const map = new Map();
    staffList.forEach((s) => {
      const br = String(s.BRANCH || 'UNASSIGNED').trim() || 'UNASSIGNED';
      const cur = map.get(br) || { branch: br, total: 0, active: 0 };
      cur.total += 1;
      if (String(s.STATUS || '').toLowerCase() === 'active') cur.active += 1;
      map.set(br, cur);
    });
    return Array.from(map.values()).sort((a, b) => a.branch.localeCompare(b.branch));
  }, [staffList]);

  return (
    <View style={vaultSharedStyles.detailBody}>
      <Text style={vaultSharedStyles.detailHeading}>Payroll Overview</Text>
      <Text style={vaultSharedStyles.detailDescription}>
        Staff Headcount, Branch Strength & Salary Summary
      </Text>

      <View style={vaultSharedStyles.metricGrid}>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f8fafc' }]}>
          <GradientText colors={['#475569', '#64748b']} style={vaultSharedStyles.metricValue}>
            {String(item.totalStaff || 0)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Total Staff</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#f0fdf4' }]}>
          <GradientText colors={['#16a34a', '#22c55e']} style={vaultSharedStyles.metricValue}>
            {String(item.active || 0)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Active</Text>
        </View>
        <View style={[vaultSharedStyles.metric, { backgroundColor: '#fff7ed' }]}>
          <GradientText colors={['#ea580c', '#f97316']} style={vaultSharedStyles.metricValue}>
            {money(item.totalPayroll || 0)}
          </GradientText>
          <Text style={vaultSharedStyles.metricLabel}>Monthly Payroll</Text>
        </View>
      </View>

      {branchStrength.length > 0 ? (
        <View style={{ marginTop: 14 }}>
          <Text style={[vaultSharedStyles.detailHeading, { fontSize: 14, marginBottom: 8 }]}>
            Branch-wise Strength ({branchStrength.length})
          </Text>
          <View style={styles.branchGrid}>
            {branchStrength.map((b) => (
              <View key={b.branch} style={styles.branchCard}>
                <Text style={styles.branchName}>{b.branch}</Text>
                <Text style={styles.branchCount}>{b.active} active / {b.total} total</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <TallyPrintBar
        title="Payroll Roster Summary"
        fileName="payroll_roster.pdf"
        buildHtml={() => buildTallyStatementHtml({
          title: 'PAYROLL ROSTER & HEADCOUNT',
          subtitle: `Active: ${item.active || 0} / Total: ${item.totalStaff || 0}`,
          metaPairs: [
            ['Total Staff', String(item.totalStaff || 0)],
            ['Active Staff', String(item.active || 0)],
            ['Estimated Monthly Payroll', money(item.totalPayroll || 0)],
          ],
          columns: [
            { label: 'Code' },
            { label: 'Name' },
            { label: 'Branch' },
            { label: 'Role' },
            { label: 'Status' },
          ],
          rows: staffList.map((s) => [
            s.STAFF_CODE || '—',
            s.STAFF_NAME || '—',
            s.BRANCH || '—',
            s.ROLE || '—',
            s.STATUS || '—',
          ]),
        })}
      />

      <View style={styles.infoNote}>
        <Text style={styles.infoNoteText}>
          Salary structure editing & monthly payroll run are currently pending backend accounting engine support (matching web ledger).
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  listItemSelected: {
    borderColor: '#475569',
    backgroundColor: '#f8fafc',
  },
  branchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  branchCard: {
    width: '48%',
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    padding: 10,
  },
  branchName: { fontSize: 12.5, fontWeight: '900', color: '#0f172a' },
  branchCount: { fontSize: 11, fontWeight: '700', color: '#64748b', marginTop: 2 },
  infoNote: {
    marginTop: 14,
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    borderRadius: 10,
    padding: 10,
  },
  infoNoteText: { fontSize: 11.5, color: '#1e40af', fontWeight: '600', lineHeight: 16 },
});

export default { EmployeesRow, EmployeesDetail, PayrollRow, PayrollDetail };
