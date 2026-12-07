import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';

/// Full-page Supplier / Customer create & edit form.
/// Preserves every field on PUT (backend does full overwrite).
class PartnerFormScreen extends ConsumerStatefulWidget {
  final bool isSupplier;
  final Map<String, dynamic>? existing;
  const PartnerFormScreen({super.key, required this.isSupplier, this.existing});

  @override
  ConsumerState<PartnerFormScreen> createState() => _PartnerFormScreenState();
}

class _PartnerFormScreenState extends ConsumerState<PartnerFormScreen> {
  final _form = GlobalKey<FormState>();
  final _company = TextEditingController();
  final _code = TextEditingController();
  final _country = TextEditingController();
  final _tax = TextEditingController();
  final _address = TextEditingController();
  final _contact = TextEditingController();
  final _phone = TextEditingController();
  final _fax = TextEditingController();
  final _email = TextEditingController();
  final _rep = TextEditingController();
  final _payTerms = TextEditingController();
  final _pod = TextEditingController();
  final _shipTerm = TextEditingController();
  final _bankName = TextEditingController();
  final _bankAcct = TextEditingController();
  final _bankAddr = TextEditingController();
  final _art2Title = TextEditingController();
  final _art2Body = TextEditingController();
  final _art3Title = TextEditingController();
  final _art3Body = TextEditingController();
  final _art4Title = TextEditingController();
  final _art4Body = TextEditingController();
  final _notes = TextEditingController();

  String? _deliveryTerm;
  bool _saving = false;

  bool get _isEdit => widget.existing != null;

  @override
  void initState() {
    super.initState();
    final e = widget.existing;
    if (e != null) {
      _company.text = safeStr(e['companyName']);
      _code.text = safeStr(e['tradeName'], safeStr(e['code']));
      _country.text = safeStr(e['country']);
      _tax.text = safeStr(e['taxCode']);
      _address.text = safeStr(e['address']);
      _contact.text = safeStr(e['contactPerson']);
      _phone.text = safeStr(e['phone']);
      _fax.text = safeStr(e['fax']);
      _email.text = safeStr(e['email']);
      _rep.text = safeStr(e['representative']);
      _payTerms.text = safeStr(e['paymentTerms']);
      _pod.text = safeStr(e['defaultPortOfDestination']);
      _shipTerm.text = safeStr(e['defaultShippingTerm']);
      _bankName.text = safeStr(e['bankName']);
      _bankAcct.text = safeStr(e['bankAccount']);
      _bankAddr.text = safeStr(e['bankAddress']);
      _art2Title.text = safeStr(e['contractArt2Title']);
      _art2Body.text = safeStr(e['contractArt2Body']);
      _art3Title.text = safeStr(e['contractArt3Title']);
      _art3Body.text = safeStr(e['contractArt3Body']);
      _art4Title.text = safeStr(e['contractArt4Title']);
      _art4Body.text = safeStr(e['contractArt4Body']);
      _notes.text = safeStr(e['notes']);
      final dt = safeStr(e['deliveryTerm']);
      if (kDeliveryTerms.contains(dt)) _deliveryTerm = dt;
    }
  }

  @override
  void dispose() {
    _company.dispose();
    _code.dispose();
    _country.dispose();
    _tax.dispose();
    _address.dispose();
    _contact.dispose();
    _phone.dispose();
    _fax.dispose();
    _email.dispose();
    _rep.dispose();
    _payTerms.dispose();
    _pod.dispose();
    _shipTerm.dispose();
    _bankName.dispose();
    _bankAcct.dispose();
    _bankAddr.dispose();
    _art2Title.dispose();
    _art2Body.dispose();
    _art3Title.dispose();
    _art3Body.dispose();
    _art4Title.dispose();
    _art4Body.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() => _saving = true);
    try {
      final body = <String, dynamic>{
        'companyName': _company.text.trim(),
        if (widget.isSupplier) 'tradeName': strOrNull(_code.text.toUpperCase()),
        'country': strOrNull(_country.text),
        'taxCode': strOrNull(_tax.text),
        'address': strOrNull(_address.text),
        'contactPerson': strOrNull(_contact.text),
        'phone': strOrNull(_phone.text),
        'fax': strOrNull(_fax.text),
        'email': strOrNull(_email.text),
        'representative': strOrNull(_rep.text),
        'paymentTerms': strOrNull(_payTerms.text),
        'deliveryTerm': _deliveryTerm,
        'defaultPortOfDestination': strOrNull(_pod.text),
        'defaultShippingTerm': strOrNull(_shipTerm.text),
        'bankName': strOrNull(_bankName.text),
        'bankAccount': strOrNull(_bankAcct.text),
        'bankAddress': strOrNull(_bankAddr.text),
        'contractArt2Title': strOrNull(_art2Title.text),
        'contractArt2Body': strOrNull(_art2Body.text),
        'contractArt3Title': strOrNull(_art3Title.text),
        'contractArt3Body': strOrNull(_art3Body.text),
        'contractArt4Title': strOrNull(_art4Title.text),
        'contractArt4Body': strOrNull(_art4Body.text),
        'notes': strOrNull(_notes.text),
      };
      final base = widget.isSupplier ? '/api/suppliers' : '/api/customers';
      final api = ref.read(apiClientProvider);
      if (_isEdit) {
        await api.put('$base/${widget.existing!['id']}', data: body);
      } else {
        await api.post(base, data: body);
      }
      if (!mounted) return;
      showSnack(context, _isEdit ? 'Đã lưu thông tin đối tác' : 'Đã thêm ${widget.isSupplier ? 'nhà cung cấp' : 'khách hàng'}');
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kind = widget.isSupplier ? 'nhà cung cấp' : 'khách hàng';
    return Scaffold(
      appBar: AppBar(title: Text(_isEdit ? 'Sửa $kind' : 'Thêm $kind')),
      body: Form(
        key: _form,
        child: ListView(padding: Sp.page, children: [
          const FormGroupTitle('Thông tin doanh nghiệp'),
          XTextField(controller: _company, label: 'Tên công ty', required: true),
          if (widget.isSupplier)
            XTextField(controller: _code, label: 'Mã viết tắt (Trade name)', textCapitalization: TextCapitalization.characters),
          Row(children: [
            Expanded(child: XTextField(controller: _country, label: 'Quốc gia')),
            const SizedBox(width: 12),
            Expanded(child: XTextField(controller: _tax, label: 'Mã số thuế')),
          ]),
          XTextField(controller: _address, label: 'Địa chỉ', maxLines: 2),
          const FormGroupTitle('Liên hệ'),
          Row(children: [
            Expanded(child: XTextField(controller: _contact, label: 'Người liên hệ')),
            const SizedBox(width: 12),
            Expanded(child: XTextField(controller: _rep, label: 'Người đại diện')),
          ]),
          Row(children: [
            Expanded(child: XTextField(controller: _phone, label: 'Điện thoại', keyboardType: TextInputType.phone)),
            const SizedBox(width: 12),
            Expanded(child: XTextField(controller: _fax, label: 'Fax')),
          ]),
          XTextField(controller: _email, label: 'Email', keyboardType: TextInputType.emailAddress, validator: V.email),
          const FormGroupTitle('Điều kiện thương mại'),
          Row(children: [
            Expanded(
              child: XDropdown<String>(
                label: 'Incoterm',
                value: _deliveryTerm,
                items: [for (final t in kDeliveryTerms) (t, t)],
                onChanged: (v) => setState(() => _deliveryTerm = v),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(child: XTextField(controller: _shipTerm, label: 'Shipping Term mặc định')),
          ]),
          XTextField(controller: _pod, label: 'Cảng đích mặc định (POD)'),
          XTextField(controller: _payTerms, label: 'Điều khoản thanh toán'),
          const FormGroupTitle('Ngân hàng'),
          XTextField(controller: _bankName, label: 'Tên ngân hàng'),
          XTextField(controller: _bankAcct, label: 'Số tài khoản'),
          XTextField(controller: _bankAddr, label: 'Địa chỉ ngân hàng'),
          const FormGroupTitle('Điều khoản hợp đồng (tuỳ chọn)'),
          XTextField(controller: _art2Title, label: 'Tiêu đề Điều 2'),
          XTextField(controller: _art2Body, label: 'Nội dung Điều 2', maxLines: 3),
          XTextField(controller: _art3Title, label: 'Tiêu đề Điều 3'),
          XTextField(controller: _art3Body, label: 'Nội dung Điều 3', maxLines: 3),
          XTextField(controller: _art4Title, label: 'Tiêu đề Điều 4'),
          XTextField(controller: _art4Body, label: 'Nội dung Điều 4', maxLines: 3),
          XTextField(controller: _notes, label: 'Ghi chú', maxLines: 3),
        ]),
      ),
      bottomNavigationBar: XBottomBar(children: [
        XButton(label: _isEdit ? 'Lưu thay đổi' : 'Tạo $kind', icon: LucideIcons.check, loading: _saving, onPressed: _save),
      ]),
    );
  }
}

/// Full-page Company Profile (Bên A / Party A) create & edit form.
class CompanyProfileFormScreen extends ConsumerStatefulWidget {
  final Map<String, dynamic>? existing;
  const CompanyProfileFormScreen({super.key, this.existing});

  @override
  ConsumerState<CompanyProfileFormScreen> createState() => _CompanyProfileFormScreenState();
}

class _CompanyProfileFormScreenState extends ConsumerState<CompanyProfileFormScreen> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _nameVi = TextEditingController();
  final _nameCn = TextEditingController();
  final _tax = TextEditingController();
  final _addr1 = TextEditingController();
  final _addr2 = TextEditingController();
  final _shortAddr = TextEditingController();
  final _tel = TextEditingController();
  final _fax = TextEditingController();
  final _email = TextEditingController();
  final _bankName = TextEditingController();
  final _bankAcct = TextEditingController();
  final _bankAddr = TextEditingController();
  final _swift = TextEditingController();
  final _rep = TextEditingController();
  final _repTitle = TextEditingController();
  final _marks = TextEditingController(text: 'H.L');
  final _pol = TextEditingController();
  final _notes = TextEditingController();

  bool _isDefault = false;
  bool _saving = false;

  bool get _isEdit => widget.existing != null;

  @override
  void initState() {
    super.initState();
    final e = widget.existing;
    if (e != null) {
      _name.text = safeStr(e['companyName']);
      _nameVi.text = safeStr(e['companyNameVi']);
      _nameCn.text = safeStr(e['companyNameCn']);
      _tax.text = safeStr(e['taxCode']);
      _addr1.text = safeStr(e['addressLine1']);
      _addr2.text = safeStr(e['addressLine2']);
      _shortAddr.text = safeStr(e['shortAddress']);
      _tel.text = safeStr(e['tel']);
      _fax.text = safeStr(e['fax']);
      _email.text = safeStr(e['email']);
      _bankName.text = safeStr(e['bankName']);
      _bankAcct.text = safeStr(e['bankAccount']);
      _bankAddr.text = safeStr(e['bankAddress']);
      _swift.text = safeStr(e['swiftCode']);
      _rep.text = safeStr(e['representative']);
      _repTitle.text = safeStr(e['representativeTitle']);
      _marks.text = safeStr(e['defaultMarksPrefix'], 'H.L');
      _pol.text = safeStr(e['defaultPortOfLoading']);
      _notes.text = safeStr(e['notes']);
      _isDefault = e['isDefault'] == true;
    }
  }

  @override
  void dispose() {
    _name.dispose();
    _nameVi.dispose();
    _nameCn.dispose();
    _tax.dispose();
    _addr1.dispose();
    _addr2.dispose();
    _shortAddr.dispose();
    _tel.dispose();
    _fax.dispose();
    _email.dispose();
    _bankName.dispose();
    _bankAcct.dispose();
    _bankAddr.dispose();
    _swift.dispose();
    _rep.dispose();
    _repTitle.dispose();
    _marks.dispose();
    _pol.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() => _saving = true);
    try {
      final body = {
        'companyName': _name.text.trim(),
        'companyNameVi': strOrNull(_nameVi.text),
        'companyNameCn': strOrNull(_nameCn.text),
        'taxCode': strOrNull(_tax.text),
        'addressLine1': strOrNull(_addr1.text),
        'addressLine2': strOrNull(_addr2.text),
        'shortAddress': strOrNull(_shortAddr.text),
        'tel': strOrNull(_tel.text),
        'fax': strOrNull(_fax.text),
        'email': strOrNull(_email.text),
        'bankName': strOrNull(_bankName.text),
        'bankAccount': strOrNull(_bankAcct.text),
        'bankAddress': strOrNull(_bankAddr.text),
        'swiftCode': strOrNull(_swift.text),
        'representative': strOrNull(_rep.text),
        'representativeTitle': strOrNull(_repTitle.text),
        'defaultMarksPrefix': strOrNull(_marks.text) ?? 'H.L',
        'defaultPortOfLoading': strOrNull(_pol.text),
        'isDefault': _isDefault,
        'notes': strOrNull(_notes.text),
      };
      final api = ref.read(apiClientProvider);
      if (_isEdit) {
        await api.put('/api/company-profiles/${widget.existing!['id']}', data: body);
      } else {
        await api.post('/api/company-profiles', data: body);
      }
      if (!mounted) return;
      showSnack(context, _isEdit ? 'Đã lưu hồ sơ công ty' : 'Đã tạo hồ sơ Bên A');
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(_isEdit ? 'Sửa hồ sơ Bên A' : 'Thêm hồ sơ Bên A')),
      body: Form(
        key: _form,
        child: ListView(padding: Sp.page, children: [
          const FormGroupTitle('Định danh công ty'),
          XTextField(controller: _name, label: 'Tên công ty (Tiếng Anh)', required: true),
          XTextField(controller: _nameVi, label: 'Tên tiếng Việt'),
          XTextField(controller: _nameCn, label: 'Tên tiếng Hoa'),
          XTextField(controller: _tax, label: 'Mã số thuế'),
          XTextField(controller: _addr1, label: 'Địa chỉ dòng 1'),
          XTextField(controller: _addr2, label: 'Địa chỉ dòng 2'),
          XTextField(controller: _shortAddr, label: 'Địa chỉ ngắn'),
          const FormGroupTitle('Liên hệ & đại diện'),
          Row(children: [
            Expanded(child: XTextField(controller: _tel, label: 'Điện thoại', keyboardType: TextInputType.phone)),
            const SizedBox(width: 12),
            Expanded(child: XTextField(controller: _fax, label: 'Fax')),
          ]),
          XTextField(controller: _email, label: 'Email', keyboardType: TextInputType.emailAddress, validator: V.email),
          Row(children: [
            Expanded(child: XTextField(controller: _rep, label: 'Người đại diện')),
            const SizedBox(width: 12),
            Expanded(child: XTextField(controller: _repTitle, label: 'Chức danh')),
          ]),
          const FormGroupTitle('Ngân hàng & chứng từ XK'),
          XTextField(controller: _bankName, label: 'Ngân hàng'),
          Row(children: [
            Expanded(child: XTextField(controller: _bankAcct, label: 'Số tài khoản')),
            const SizedBox(width: 12),
            Expanded(child: XTextField(controller: _swift, label: 'SWIFT Code')),
          ]),
          XTextField(controller: _bankAddr, label: 'Địa chỉ ngân hàng'),
          Row(children: [
            Expanded(child: XTextField(controller: _pol, label: 'Cảng đi mặc định (POL)')),
            const SizedBox(width: 12),
            SizedBox(width: 110, child: XTextField(controller: _marks, label: 'Marks prefix')),
          ]),
          XSwitchRow(
            title: 'Đặt làm hồ sơ mặc định',
            value: _isDefault,
            onChanged: (v) => setState(() => _isDefault = v),
          ),
          XTextField(controller: _notes, label: 'Ghi chú', maxLines: 2),
        ]),
      ),
      bottomNavigationBar: XBottomBar(children: [
        XButton(label: 'Lưu hồ sơ', icon: LucideIcons.check, loading: _saving, onPressed: _save),
      ]),
    );
  }
}
