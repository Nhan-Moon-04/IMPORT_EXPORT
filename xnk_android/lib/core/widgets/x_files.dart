import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:open_filex/open_filex.dart';
import 'package:share_plus/share_plus.dart';
import '../network/api_client.dart';
import 'x_basics.dart';

/// Allowed upload extensions (backend checks magic bytes, max 15 MB).
const kUploadExtensions = ['pdf', 'xlsx', 'xlsm', 'xls', 'docx', 'doc', 'csv', 'txt', 'xml', 'png', 'jpg', 'jpeg', 'webp'];

/// Downloads an authenticated file then opens it (or shares it when [share]).
/// Shows a blocking progress dialog and error snackbars.
Future<File?> downloadAndOpen(
  BuildContext context,
  ApiClient api,
  String path, {
  required String fileName,
  bool share = false,
  String method = 'GET',
  dynamic data,
}) async {
  final nav = Navigator.of(context, rootNavigator: true);
  showDialog<void>(
    context: context,
    barrierDismissible: false,
    builder: (_) => const PopScope(
      canPop: false,
      child: Center(child: Card(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()))),
    ),
  );
  try {
    final file = await api.downloadFile(path, suggestedFileName: fileName, method: method, data: data);
    nav.pop();
    if (share) {
      await Share.shareXFiles([XFile(file.path)], text: fileName);
    } else {
      final r = await OpenFilex.open(file.path);
      if (r.type != ResultType.done && context.mounted) {
        showSnack(context, 'Đã tải "$fileName" nhưng máy chưa có ứng dụng mở được tệp này.', error: true);
      }
    }
    return file;
  } catch (e) {
    nav.pop();
    if (context.mounted) showSnack(context, e.toString(), error: true);
    return null;
  }
}

/// Lets the user pick one file. Returns null when cancelled or too large.
Future<PlatformFile?> pickUploadFile(BuildContext context, {List<String>? extensions}) async {
  final res = await FilePicker.platform.pickFiles(
    type: FileType.custom,
    allowedExtensions: extensions ?? kUploadExtensions,
    withData: false,
  );
  final f = res?.files.single;
  if (f == null || f.path == null) return null;
  if (f.size > 15 * 1024 * 1024) {
    if (context.mounted) showSnack(context, 'Tệp vượt quá 15 MB, vui lòng chọn tệp nhỏ hơn.', error: true);
    return null;
  }
  return f;
}
