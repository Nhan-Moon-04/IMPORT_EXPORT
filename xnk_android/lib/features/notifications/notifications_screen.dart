import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../shipments/shipment_detail_screen.dart';
import 'alerts_provider.dart';

class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  String _filter = 'ALL'; // ALL | urgent | eta | docs | ready

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final alertsAsync = ref.watch(alertsProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Cảnh báo vận hành'),
        actions: [
          IconButton(
            tooltip: 'Làm mới',
            icon: const Icon(LucideIcons.refreshCw, size: 19),
            onPressed: () {
              ref.read(apiClientProvider).invalidateCache();
              ref.invalidate(alertsProvider);
            },
          ),
        ],
      ),
      body: alertsAsync.when(
        loading: () => const XLoadingList(),
        error: (e, _) => XError(
          message: e.toString(),
          onRetry: () => ref.invalidate(alertsProvider),
        ),
        data: (data) {
          final filtered = data.alerts.where((a) {
            if (_filter == 'urgent') return a.severity >= 2;
            if (_filter == 'ALL') return true;
            return a.kind == _filter;
          }).toList();

          final counts = <String, int>{
            'ALL': data.alerts.length,
            'urgent': data.urgentCount,
            'eta': data.alerts.where((a) => a.kind == 'eta').length,
            'docs': data.alerts.where((a) => a.kind == 'docs').length,
            'ready': data.alerts.where((a) => a.kind == 'ready').length,
          };

          return RefreshIndicator(
            color: c.primary,
            backgroundColor: c.surface,
            onRefresh: () async {
              ref.read(apiClientProvider).invalidateCache();
              ref.invalidate(alertsProvider);
              await ref.read(alertsProvider.future);
            },
            child: Column(children: [
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: XFilterChips<String>(
                  options: const [
                    ('ALL', 'Tất cả'),
                    ('urgent', 'Khẩn cấp'),
                    ('eta', 'ETA'),
                    ('docs', 'Thiếu chứng từ'),
                    ('ready', 'Sẵn sàng chốt'),
                  ],
                  counts: counts,
                  selected: _filter,
                  onChanged: (v) => setState(() => _filter = v),
                ),
              ),
              Expanded(
                child: filtered.isEmpty
                    ? const XEmpty(
                        icon: LucideIcons.circleCheck,
                        title: 'Không có cảnh báo nào',
                        message: 'Các lô hàng đang mở đều ổn định.',
                      )
                    : ListView.separated(
                        physics: const ClampingScrollPhysics(parent: AlwaysScrollableScrollPhysics()),
                        padding: const EdgeInsets.fromLTRB(16, 4, 16, 28),
                        itemCount: filtered.length,
                        separatorBuilder: (_, _) => const SizedBox(height: 10),
                        itemBuilder: (ctx, i) {
                          final a = filtered[i];
                          final icon = switch (a.kind) {
                            'eta' => LucideIcons.clockAlert,
                            'ready' => LucideIcons.circleCheck,
                            _ => LucideIcons.fileWarning,
                          };
                          return XCard(
                            accent: ctx.tone(a.tone),
                            onTap: () async {
                              final changed = await pushPage<bool>(
                                ctx,
                                ShipmentDetailScreen(shipmentId: a.shipmentId, initialTab: a.targetTab),
                              );
                              if (changed == true) ref.invalidate(alertsProvider);
                            },
                            child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
                              Container(
                                width: 42,
                                height: 42,
                                decoration: BoxDecoration(
                                  color: ctx.toneSoft(a.tone),
                                  borderRadius: BorderRadius.circular(14),
                                ),
                                child: Icon(icon, size: 20, color: ctx.tone(a.tone)),
                              ),
                              const SizedBox(width: 13),
                              Expanded(
                                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                  Wrap(
                                    spacing: 8,
                                    runSpacing: 4,
                                    crossAxisAlignment: WrapCrossAlignment.center,
                                    children: [
                                      Text(
                                        a.code,
                                        style: AppTheme.mono(size: 14, weight: FontWeight.w800, color: c.text),
                                      ),
                                      StatusChip(a.title, tone: a.tone, dense: true),
                                    ],
                                  ),
                                  const SizedBox(height: 4),
                                  Text(a.detail, style: ctx.tt.bodySmall?.copyWith(color: c.textSub)),
                                ]),
                              ),
                              const SizedBox(width: 6),
                              Icon(LucideIcons.chevronRight, size: 17, color: c.muted),
                            ]),
                          );
                        },
                      ),
              ),
            ]),
          );
        },
      ),
    );
  }
}
