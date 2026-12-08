import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../network/api_client.dart';
import '../theme/app_theme.dart';
import 'x_basics.dart';

/// Lets a parent trigger a reload (e.g. after create/delete).
class PagedListController {
  Future<void> Function()? _refresh;
  Future<void> refresh() async => _refresh?.call();
}

/// Infinite-scroll list over a server-paged endpoint, with pull-to-refresh,
/// structured skeleton loading, empty & error states, and responsive measure on tablets.
class PagedList extends ConsumerStatefulWidget {
  final Future<PageResult> Function(int page, int pageSize) fetch;
  final Widget Function(BuildContext context, Map<String, dynamic> item, int index) itemBuilder;
  final int pageSize;
  final Widget? header;
  final Widget? empty;
  final PagedListController? controller;
  final EdgeInsetsGeometry padding;
  final double spacing;
  final ValueChanged<PageResult>? onFirstPage;

  /// Optional client-side filter applied to each loaded page.
  final bool Function(Map<String, dynamic>)? where;

  const PagedList({
    super.key,
    required this.fetch,
    required this.itemBuilder,
    this.pageSize = 20,
    this.header,
    this.empty,
    this.controller,
    this.padding = const EdgeInsets.fromLTRB(16, 8, 16, 96),
    this.spacing = 10,
    this.onFirstPage,
    this.where,
  });

  @override
  ConsumerState<PagedList> createState() => _PagedListState();
}

class _PagedListState extends ConsumerState<PagedList> {
  final _scroll = ScrollController();
  final List<Map<String, dynamic>> _items = [];
  int _page = 0;
  int _total = 0;
  bool _hasMore = true;
  bool _loading = false;
  String? _error;
  int _seq = 0;
  int _autoFetchBurst = 0;

  @override
  void initState() {
    super.initState();
    widget.controller?._refresh = _refresh;
    _scroll.addListener(_onScroll);
    _loadMore(resetBurst: true);
  }

  @override
  void didUpdateWidget(covariant PagedList old) {
    super.didUpdateWidget(old);
    widget.controller?._refresh = _refresh;
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  void _onScroll() {
    if (_scroll.position.pixels > _scroll.position.maxScrollExtent - 400) {
      _loadMore(resetBurst: true);
    }
  }

  Future<void> _refresh() async {
    ref.read(apiClientProvider).invalidateCache();
    _seq++;
    setState(() {
      _items.clear();
      _page = 0;
      _hasMore = true;
      _loading = false;
      _error = null;
    });
    await _loadMore(resetBurst: true);
  }

  Future<void> _loadMore({bool resetBurst = false}) async {
    if (_loading || !_hasMore) return;
    if (resetBurst) _autoFetchBurst = 0;
    final seq = _seq;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final r = await widget.fetch(_page + 1, widget.pageSize);
      if (!mounted || seq != _seq) return;
      final rows = widget.where == null ? r.items : r.items.where(widget.where!).toList();
      setState(() {
        _page++;
        _items.addAll(rows);
        _total = r.totalCount;
        _hasMore = r.hasMore && r.items.isNotEmpty;
        _loading = false;
      });
      if (_page == 1) widget.onFirstPage?.call(r);
      // Guard client-filter auto-fetch to max 3 consecutive pages so empty filters don't hammer API.
      if (widget.where != null && _hasMore && _items.length < 8 && _autoFetchBurst < 3) {
        _autoFetchBurst++;
        _loadMore();
      }
    } catch (e) {
      if (!mounted || seq != _seq) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final firstLoad = _items.isEmpty && (_loading || (_page == 0 && _error == null));

    Widget body;
    if (firstLoad) {
      body = ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.zero,
        children: [
          ?widget.header,
          const XLoadingList(shrinkWrap: true),
        ],
      );
    } else if (_items.isEmpty && _error != null) {
      body = ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        children: [?widget.header, XError(message: _error!, onRetry: _refresh)],
      );
    } else if (_items.isEmpty) {
      body = ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          ?widget.header,
          widget.empty ?? const XEmpty(icon: LucideIcons.inbox, title: 'Chưa có dữ liệu'),
        ],
      );
    } else {
      final headerCount = widget.header == null ? 0 : 1;
      body = ListView.builder(
        controller: _scroll,
        physics: const AlwaysScrollableScrollPhysics(),
        padding: widget.padding,
        itemCount: headerCount + _items.length + 1,
        itemBuilder: (ctx, i) {
          if (headerCount == 1 && i == 0) return widget.header!;
          final idx = i - headerCount;
          if (idx == _items.length) {
            if (_error != null) {
              return Padding(
                padding: const EdgeInsets.all(16),
                child: Center(
                  child: TextButton.icon(
                    onPressed: () => _loadMore(resetBurst: true),
                    icon: const Icon(LucideIcons.refreshCw, size: 16),
                    label: const Text('Tải thêm thất bại — thử lại'),
                  ),
                ),
              );
            }
            if (_hasMore) {
              return Padding(
                padding: const EdgeInsets.all(18),
                child: Center(
                  child: _loading
                      ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2))
                      : TextButton.icon(
                          onPressed: () => _loadMore(resetBurst: true),
                          icon: const Icon(LucideIcons.chevronDown, size: 16),
                          label: const Text('Tải thêm'),
                        ),
                ),
              );
            }
            return Padding(
              padding: const EdgeInsets.symmetric(vertical: 16),
              child: Center(
                child: Text(
                  'Đã hiển thị ${_items.length}${widget.where == null ? '/$_total' : ''} bản ghi',
                  style: context.tt.bodySmall?.copyWith(color: c.muted),
                ),
              ),
            );
          }
          return Padding(
            padding: EdgeInsets.only(bottom: widget.spacing),
            child: KeyedSubtree(
              key: ValueKey(_items[idx]['id'] ?? idx),
              child: widget.itemBuilder(ctx, _items[idx], idx),
            ),
          );
        },
      );
    }

    return XConstrainedBody(child: RefreshIndicator(onRefresh: _refresh, child: body));
  }
}

/// Simple async loader for one-shot screens (detail pages, dashboards).
/// Shows structured skeleton → content / error with retry; surfaces pull-to-refresh errors via SnackBar.
class AsyncView<T> extends ConsumerStatefulWidget {
  final Future<T> Function(bool force) load;
  final Widget Function(BuildContext context, T data, Future<void> Function() reload) builder;
  final Widget? loading;

  const AsyncView({super.key, required this.load, required this.builder, this.loading});

  @override
  ConsumerState<AsyncView<T>> createState() => _AsyncViewState<T>();
}

class _AsyncViewState<T> extends ConsumerState<AsyncView<T>> {
  T? _data;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _run(false);
  }

  Future<void> _run(bool force) async {
    setState(() {
      _loading = _data == null;
      _error = null;
    });
    try {
      final d = await widget.load(force);
      if (!mounted) return;
      setState(() {
        _data = d;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      final hadData = _data != null;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
      if (hadData) {
        showSnack(context, 'Không thể làm mới: $e', error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return widget.loading ?? const XLoadingList();
    if (_error != null && _data == null) return XError(message: _error!, onRetry: () => _run(true));
    return widget.builder(context, _data as T, () => _run(true));
  }
}
