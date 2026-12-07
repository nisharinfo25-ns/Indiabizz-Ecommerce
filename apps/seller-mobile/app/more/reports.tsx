import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR, formatISTDateTime } from '@indiabizz/business-logic';
import type { SalesReportData } from '@indiabizz/shared-types';
import { GoldButton } from '@/components/UIPrimitives';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileReportsScreen() {
  const [report, setReport] = useState<SalesReportData | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const end = new Date().toISOString();
    const start = new Date(Date.now() - 30 * 86400000).toISOString();
    void new IndiabizzApiClient(getMobileSupabase()).getSalesReport(start, end).then(setReport);
  }, []);

  async function generateAndSharePdf() {
    if (!report) return;
    setBusy(true);
    try {
      const rows = report.by_product
        .map(
          (p) =>
            `<tr><td>${p.product_name} (${p.sku})</td><td>${p.units_sold}</td><td style="text-align:right">${formatINR(p.revenue_paise)}</td></tr>`
        )
        .join('');

      const html = `
        <html><body style="font-family:Arial,sans-serif;padding:24px;color:#111;">
          <div style="background:#080808;color:#D4AF37;padding:14px 18px;border-radius:8px;display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:20px;letter-spacing:1px;">INDIABIZZ</strong>
            <span style="font-size:12px;">30-Day Verified Sales Report</span>
          </div>
          <p style="font-size:12px;color:#555;">Generated (IST): ${formatISTDateTime(new Date())} | Developed by Code &amp; Construct</p>
          <table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:13px;">
            <tr><td>Total Orders</td><td><strong>${report.summary.total_orders}</strong></td></tr>
            <tr><td>Verified Payments</td><td><strong>${report.summary.verified_payments_count}</strong></td></tr>
            <tr><td>Verified Sales</td><td><strong>${formatINR(report.summary.verified_sales_paise)}</strong></td></tr>
            <tr><td>Delivered Order Value</td><td><strong>${formatINR(report.summary.delivered_order_value_paise)}</strong></td></tr>
          </table>
          <h3 style="margin-top:20px;">Product-Wise Sales</h3>
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <tr style="background:#f5f0dc;"><th align="left">Product</th><th align="left">Units</th><th align="right">Revenue</th></tr>
            ${rows}
          </table>
        </body></html>
      `;

      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'INDIABIZZ Sales Report PDF' });
      } else {
        Alert.alert('PDF Saved', `Saved to ${uri}`);
      }
    } catch (e) {
      Alert.alert('PDF Error', e instanceof Error ? e.message : 'Unable to export PDF.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, gap: 12 }}>
      {!report ? (
        <Text style={{ color: COLORS.secondaryText }}>Loading 30-day report...</Text>
      ) : (
        <>
          <View style={commonStyles.card}>
            <Text style={styles.label}>30-Day Verified Sales (INR)</Text>
            <Text style={styles.gold}>{formatINR(report.summary.verified_sales_paise)}</Text>
            <Text style={styles.meta}>
              Verified Payments: {report.summary.verified_payments_count} &bull; Delivered Value: {formatINR(report.summary.delivered_order_value_paise)}
            </Text>
          </View>
          <GoldButton title="Download & Share PDF Report" onPress={() => void generateAndSharePdf()} loading={busy} />
          <View style={commonStyles.card}>
            <Text style={styles.section}>Top Categories</Text>
            {report.by_category.map((c) => (
              <View key={c.category_name} style={styles.row}>
                <Text style={styles.text}>{c.category_name} ({c.units_sold})</Text>
                <Text style={styles.goldSm}>{formatINR(c.revenue_paise)}</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  label: { color: COLORS.secondaryText, fontSize: 12 },
  gold: { color: COLORS.primaryGold, fontSize: 22, fontWeight: '700', marginTop: 4 },
  meta: { color: COLORS.secondaryText, fontSize: 12, marginTop: 6 },
  section: { color: COLORS.primaryGold, fontSize: 13, fontWeight: '700', marginBottom: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderTopWidth: 1, borderTopColor: COLORS.border },
  text: { color: COLORS.primaryText, fontSize: 13 },
  goldSm: { color: COLORS.primaryGold, fontSize: 13, fontWeight: '700' },
});
