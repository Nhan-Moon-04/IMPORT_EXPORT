Attribute VB_Name = "Module5"
Sub GenerateAll()
    Application.ScreenUpdating = False
    Application.Calculation = xlCalculationManual
    Dim wsI As Worksheet: Set wsI = ThisWorkbook.Sheets("INPUT")
    Dim nLots As Long: nLots = 0
    Dim i As Long
    For i = 31 To 40
        If Trim(wsI.Cells(i, 2).Value) <> "" Then nLots = nLots + 1
    Next i
    If nLots = 0 Then MsgBox "Chua nhap lo hang nao!": Exit Sub
    ' Force CTNS NO column (H) in INPUT to Text format to prevent date auto-conversion
    wsI.Range("H31:H40").NumberFormat = "@"
    ' ===== FIX 1: Contract No KHONG con tu dong gen - lay tu o F6 do user nhap =====
    Dim cNo As String
    cNo = Trim(CStr(wsI.Range("F6").Value))
    If cNo = "" Then
        MsgBox "Vui long nhap Contract No. vao o F6 (vd: HL-LCW-20260506)!", vbExclamation
        Application.Calculation = xlCalculationAutomatic
        Application.ScreenUpdating = True
        Exit Sub
    End If
    ' ===== FIX: Lay ngay chung tu tu o C6 (user nhap), khong tu ghi de =====
    Dim dDate As String, dDateLong As String
    If IsDate(wsI.Range("C6").Value) Then
        dDate = Format(wsI.Range("C6").Value, "DD/MM/YYYY")
        dDateLong = Format(wsI.Range("C6").Value, "MMMM DD, YYYY")
    Else
        dDate = Format(Date, "DD/MM/YYYY")
        dDateLong = Format(Date, "MMMM DD, YYYY")
        wsI.Range("C6").Value = Date
    End If
    Dim pFrom As String: pFrom = CStr(wsI.Range("C7").Value)
    Dim pTo As String: pTo = CStr(wsI.Range("F7").Value)
    Dim sTerm As String: sTerm = CStr(wsI.Range("C8").Value)
    ' ===== NEW: N/M Pkg/No - tuy chon co hien thi hay khong (cho tieu ngach) =====
    ' wsI.Cells(9, 6) = F9: so luong N/M Pkg/No (vd: 7). De trong = khong hien thi.
    Dim nmPkgRaw As String: nmPkgRaw = Trim(CStr(wsI.Cells(9, 6).Value))
    Dim showNMPkg As Boolean: showNMPkg = (nmPkgRaw <> "")
    Dim nmPkgVal As String: nmPkgVal = nmPkgRaw
    ' ===== NEW: Tuy chon hien thi/an C/NO (Carton range) tren PACKING LIST/INVOICE/SALES CONTRACT
    ' wsI.Cells(10, 6) = F10: nhap "KHONG" / "NO" / "0" de an dong C/NO. De trong = co hien thi
    Dim hideCNO As Boolean
    Dim cnoOpt As String: cnoOpt = UCase(Trim(CStr(wsI.Cells(10, 6).Value)))
    hideCNO = (cnoOpt = "KHONG" Or cnoOpt = "NO" Or cnoOpt = "0" Or cnoOpt = "AN" Or cnoOpt = "HIDE")
    Dim bN As String: bN = CStr(wsI.Cells(13, 3).Value)
    Dim bA As String: bA = CStr(wsI.Cells(14, 3).Value)
    Dim bT As String: bT = CStr(wsI.Cells(15, 3).Value)
    Dim bF As String: bF = CStr(wsI.Cells(16, 3).Value)
    Dim bAc As String: bAc = CStr(wsI.Cells(17, 3).Value)
    Dim bBk As String: bBk = CStr(wsI.Cells(18, 3).Value)
    Dim bBA As String: bBA = CStr(wsI.Cells(19, 3).Value)
    Dim bRp As String: bRp = CStr(wsI.Cells(20, 3).Value)
    ' ===== FIX 2: Delivery No / PO No / Tax / License giu nguyen so 0 dau =====
    ' Ep format Text TRUOC khi doc; xu ly truong hop Excel da convert thanh so
    ' Neu user khai bao do dai chuan o K20 (dNo) / K21 (PO) -> macro tu bu so 0 dau
    wsI.Cells(23, 3).NumberFormat = "@"   ' Delivery No
    wsI.Cells(25, 3).NumberFormat = "@"   ' PO No
    wsI.Cells(24, 6).NumberFormat = "@"   ' Tax code
    wsI.Cells(25, 6).NumberFormat = "@"   ' License plate
    wsI.Cells(27, 3).NumberFormat = "@"   ' Customer TEL
    wsI.Cells(27, 6).NumberFormat = "@"   ' Customer FAX
    Dim dNo As String: dNo = PadLeadingZeros(wsI.Cells(23, 3), CLng(Val(wsI.Cells(20, 11).Value)))
    Dim dDt As String: dDt = wsI.Cells(24, 3).Text
    Dim dPO As String: dPO = PadLeadingZeros(wsI.Cells(25, 3), CLng(Val(wsI.Cells(21, 11).Value)))
    Dim dCu As String: dCu = CStr(wsI.Cells(23, 6).Value)
    Dim dTx As String: dTx = Trim(wsI.Cells(24, 6).Text)
    Dim dPl As String: dPl = Trim(wsI.Cells(25, 6).Text)
    Dim dAd As String: dAd = CStr(wsI.Cells(26, 3).Value)
    ' ===== NEW: Doc cac dieu khoan SALES CONTRACT tuy chinh =====
    ' Cho phep user nhap rieng tung Article tren INPUT (cot J, dong 5-15)
    ' De trong se dung mac dinh
    Dim scArt2Title As String, scArt2Body As String
    Dim scArt3Title As String, scArt3Body As String
    Dim scArt4Title As String, scArt4Body As String
    scArt2Title = Trim(CStr(wsI.Cells(5, 11).Value))   ' K5
    scArt2Body = CStr(wsI.Cells(6, 11).Value)          ' K6
    scArt3Title = Trim(CStr(wsI.Cells(7, 11).Value))   ' K7
    scArt3Body = CStr(wsI.Cells(8, 11).Value)          ' K8
    scArt4Title = Trim(CStr(wsI.Cells(9, 11).Value))   ' K9
    scArt4Body = CStr(wsI.Cells(10, 11).Value)         ' K10
    If scArt2Title = "" Then scArt2Title = "Payment term"
    If scArt2Body = "" Then
        scArt2Body = "   By Telegraphic Transfers Remittance (TTR) or by Cash Transfers  100% value of contract." & vbLf & _
                     "from the day Party A deliver cargoes. Pay through the bank for HIEP LOI CO., LTD."
    End If
    If scArt3Title = "" Then scArt3Title = "Shipment"
    If scArt3Body = "" Then
        scArt3Body = "   Shipment : Within 30 days with the following details" & vbLf & _
                     "   - Port  of loading : " & pFrom & vbLf & _
                     "   - Port of Destination: " & pTo & vbLf & _
                     "   Following shipment documents are required :Bill of lading, Commercial invoice , packing list ,all in triplicate"
    End If
    If scArt4Title = "" Then scArt4Title = "Other conditions"
    If scArt4Body = "" Then
        scArt4Body = "   This contract comes into effect from the day of signing. In cases of any amendment of this contract, the parties" & vbLf & _
                     "concerned shall agree to confirm in writing. Other term not mentioned in this contract should be referred to Incoterms 2010." & vbLf & _
                     "   This contract is made in four (02) in English with the same value. Each party keeps two ( 01) with equal value."
    End If
    Dim LN(1 To 10) As String, LC(1 To 10) As String, LCN(1 To 10) As String
    Dim LP(1 To 10) As Double, LB(1 To 10) As String, LCo(1 To 10) As String
    Dim LR(1 To 10) As String, LW(1 To 10) As Double
    Dim idx As Long: idx = 0
    For i = 31 To 40
        If Trim(wsI.Cells(i, 2).Value) <> "" Then
            idx = idx + 1: LN(idx) = CStr(wsI.Cells(i, 2).Value): LC(idx) = CStr(wsI.Cells(i, 3).Value)
            LCN(idx) = CStr(wsI.Cells(i, 4).Value): LP(idx) = Val(wsI.Cells(i, 5).Value)
            LB(idx) = CStr(wsI.Cells(i, 6).Value): LCo(idx) = CStr(wsI.Cells(i, 7).Value)
            LR(idx) = wsI.Cells(i, 8).Text: LW(idx) = Val(wsI.Cells(i, 9).Value)
        End If
    Next i
    Dim lCarts() As String: ReDim lCarts(1 To nLots)
    Dim lCC(1 To 10) As Long
    For i = 1 To nLots
        Dim ca As String: ca = ""
        Dim pts() As String: pts = Split(LR(i), ",")
        Dim p As Long
        For p = 0 To UBound(pts)
            Dim rg As String: rg = Trim(pts(p))
            If InStr(rg, "-") > 0 Then
                Dim rp() As String: rp = Split(rg, "-")
                Dim s As Long: s = Val(Trim(rp(0)))
                Dim e As Long: e = Val(Trim(rp(1)))
                Dim j As Long
                For j = s To e
                    If ca <> "" Then ca = ca & "|"
                    ca = ca & j
                Next j
            End If
        Next p
        lCarts(i) = ca
        If ca <> "" Then lCC(i) = UBound(Split(ca, "|")) + 1 Else lCC(i) = 0
    Next i
    Dim wsD As Worksheet: Set wsD = ThisWorkbook.Sheets("DETAIL PACKING LIST")
    wsD.Cells.Clear
    wsD.Cells.Font.Size = 11: wsD.Cells.Font.Name = "Arial"
    wsD.Columns(1).ColumnWidth = 3: wsD.Columns(2).ColumnWidth = 22: wsD.Columns(3).ColumnWidth = 38
    wsD.Columns(4).ColumnWidth = 10: wsD.Columns(5).ColumnWidth = 12: wsD.Columns(6).ColumnWidth = 12
    wsD.Columns(7).ColumnWidth = 14: wsD.Columns(8).ColumnWidth = 14: wsD.Columns(9).ColumnWidth = 22: wsD.Columns(10).ColumnWidth = 8
    Dim r As Long: r = 1
    wsD.Range("A1:J1").Merge
    With wsD.Cells(1, 1): .Value = "DETAIL PACKING LIST": .Font.Size = 19: .Font.Bold = True: .Font.Underline = xlUnderlineStyleDouble: .HorizontalAlignment = xlCenter: End With
    r = 3: Dim sR As Long: sR = r
    wsD.Cells(r, 6).Value = "TOTAL NET WEIGHT:": r = r + 1
    wsD.Cells(r, 6).Value = "TOTAL GROSS WEIGHT:": r = r + 1
    wsD.Cells(r, 6).Value = "TOTAL CARTONS:": r = r + 1
    wsD.Cells(r, 6).Value = "NAME OF DOCUMENT:": wsD.Cells(r, 9).Value = cNo: r = r + 1
    wsD.Cells(r, 6).Value = "DATE OF DOCUMENT:": wsD.Cells(r, 9).Value = dDate: r = r + 1
    Dim sr2 As Long
    For sr2 = sR To r - 1
        wsD.Range(wsD.Cells(sr2, 6), wsD.Cells(sr2, 8)).Merge
        wsD.Cells(sr2, 6).Font.Bold = True: wsD.Cells(sr2, 6).HorizontalAlignment = xlRight
        wsD.Cells(sr2, 9).Font.Bold = True: wsD.Cells(sr2, 9).HorizontalAlignment = xlCenter
    Next sr2
    Dim hd: hd = Array("", "DETAIL", "", "CARTON NO.", "NET WEIGHT", "GROSS WEIGHT", "COLOR BELT", "COLOR CONE", "WEIGHT/CONE", "PRICE")
    Dim ci As Long
    Dim hdRow As Long: hdRow = r
    For ci = 2 To 10
        With wsD.Cells(r, ci): .Value = hd(ci - 1): .Font.Bold = True: .HorizontalAlignment = xlCenter: .VerticalAlignment = xlCenter: .WrapText = True: .Borders.LineStyle = xlContinuous: End With
    Next ci: r = r + 1
    Dim tR(1 To 10) As Long: Dim mxC As Long: mxC = 0
    Dim fixR As Long, fixC As Long
    For i = 1 To nLots
        Dim ls As Long: ls = r
        With wsD.Cells(r, 2): .Value = "NAME OF GOODS:": .Font.Bold = True: .Borders.LineStyle = xlContinuous: .VerticalAlignment = xlCenter: End With
        With wsD.Cells(r, 3): .Value = LN(i): .Borders.LineStyle = xlContinuous: .WrapText = True: .VerticalAlignment = xlCenter: End With
        With wsD.Cells(r, 10): .Value = LP(i): .Font.Bold = True: .HorizontalAlignment = xlCenter: .VerticalAlignment = xlCenter: End With: r = r + 1
        With wsD.Cells(r, 2): .Value = "QUANTITY OF CNTS:": .Font.Bold = True: .Borders.LineStyle = xlContinuous: .VerticalAlignment = xlCenter: End With
        With wsD.Cells(r, 3): .Value = lCC(i): .Borders.LineStyle = xlContinuous: .VerticalAlignment = xlCenter: End With: r = r + 1
        With wsD.Cells(r, 2): .Value = "CTNS NO.:": .Font.Bold = True: .Borders.LineStyle = xlContinuous: .VerticalAlignment = xlCenter: End With
        With wsD.Cells(r, 3): .NumberFormat = "@": .Value = LR(i): .Borders.LineStyle = xlContinuous: .VerticalAlignment = xlCenter: End With: r = r + 1
        Dim nR As Long: nR = r
        With wsD.Cells(r, 2): .Value = "NET WEIGHT:": .Font.Bold = True: .Borders.LineStyle = xlContinuous: .VerticalAlignment = xlCenter: End With
        With wsD.Cells(r, 3): .Borders.LineStyle = xlContinuous: .VerticalAlignment = xlCenter: End With: r = r + 1
        Dim gR As Long: gR = r
        With wsD.Cells(r, 2): .Value = "GROSS WEIGHT:": .Font.Bold = True: .Borders.LineStyle = xlContinuous: .VerticalAlignment = xlCenter: End With
        With wsD.Cells(r, 3): .Borders.LineStyle = xlContinuous: .VerticalAlignment = xlCenter: End With: r = r + 1
        With wsD.Cells(r, 2): .Value = "ITEM CODE:": .Font.Bold = True: .Borders.LineStyle = xlContinuous: .VerticalAlignment = xlCenter: End With
        With wsD.Cells(r, 3): .NumberFormat = "@": .Value = LC(i): .HorizontalAlignment = xlRight: .Borders.LineStyle = xlContinuous: .VerticalAlignment = xlCenter: End With: r = r + 1
        With wsD.Cells(r, 2): .Value = ChrW(21697) & ChrW(21517): .Font.Bold = True: .Borders.LineStyle = xlContinuous: .VerticalAlignment = xlCenter: End With
        With wsD.Cells(r, 3): .Value = LCN(i): .HorizontalAlignment = xlRight: .Borders.LineStyle = xlContinuous: .WrapText = True: .VerticalAlignment = xlCenter: End With
        If lCarts(i) <> "" Then
            Dim cNs() As String: cNs = Split(lCarts(i), "|")
            Dim cn As Long
            For cn = 0 To UBound(cNs)
                Dim cr As Long: cr = ls + cn
                Dim cNum As Long: cNum = CLng(cNs(cn))
                If cNum > mxC Then mxC = cNum
                wsD.Cells(cr, 4).Value = cNum: wsD.Cells(cr, 4).HorizontalAlignment = xlCenter: wsD.Cells(cr, 4).VerticalAlignment = xlCenter
                wsD.Cells(cr, 5).HorizontalAlignment = xlCenter: wsD.Cells(cr, 5).VerticalAlignment = xlCenter
                wsD.Cells(cr, 6).HorizontalAlignment = xlCenter: wsD.Cells(cr, 6).VerticalAlignment = xlCenter
                wsD.Cells(cr, 7).Value = LB(i): wsD.Cells(cr, 7).HorizontalAlignment = xlCenter: wsD.Cells(cr, 7).VerticalAlignment = xlCenter
                wsD.Cells(cr, 8).Value = LCo(i): wsD.Cells(cr, 8).HorizontalAlignment = xlCenter: wsD.Cells(cr, 8).VerticalAlignment = xlCenter
                wsD.Cells(cr, 9).Value = LW(i): wsD.Cells(cr, 9).HorizontalAlignment = xlCenter: wsD.Cells(cr, 9).VerticalAlignment = xlCenter
                Dim bc As Long: For bc = 4 To 9: wsD.Cells(cr, bc).Borders.LineStyle = xlContinuous: Next bc
            Next cn
        End If
        Dim eR As Long
        If lCC(i) > 7 Then eR = ls + lCC(i) - 1 Else eR = ls + 6
        r = eR + 1
        wsD.Cells(nR, 3).Value = "=SUM(E" & ls & ":E" & eR & ")"
        wsD.Cells(gR, 3).Value = "=SUM(F" & ls & ":F" & eR & ")"
        ' ===== FIX: Apply borders to ALL cells in lot block (ls to eR, cols 2-10) =====
        ' But skip borders on cols B,C for rows BELOW the Chinese name row (ls+6) to eR
        Dim cnRow As Long: cnRow = ls + 6
        For fixR = ls To eR
            For fixC = 2 To 10
                If fixR > cnRow And (fixC = 2 Or fixC = 3) Then
                    wsD.Cells(fixR, fixC).Borders.LineStyle = xlNone
                Else
                    wsD.Cells(fixR, fixC).Borders.LineStyle = xlContinuous
                End If
                wsD.Cells(fixR, fixC).VerticalAlignment = xlCenter
            Next fixC
        Next fixR
        ' ===== END FIX =====
        wsD.Cells(r, 4).Value = "=COUNTA(D" & ls & ":D" & eR & ")"
        wsD.Cells(r, 5).Value = "=SUM(E" & ls & ":E" & eR & ")"
        wsD.Cells(r, 6).Value = "=SUM(F" & ls & ":F" & eR & ")"
        wsD.Range(wsD.Cells(r, 2), wsD.Cells(r, 3)).Merge
        wsD.Cells(r, 2).Value = "TOTAL"
        With wsD.Range(wsD.Cells(r, 2), wsD.Cells(r, 3))
            .Borders(xlEdgeLeft).LineStyle = xlContinuous
            .Borders(xlEdgeRight).LineStyle = xlContinuous
            .Borders(xlEdgeTop).LineStyle = xlContinuous
            .Borders(xlEdgeBottom).LineStyle = xlContinuous
        End With
        For bc = 2 To 10
            With wsD.Cells(r, bc): .Font.Bold = True: .HorizontalAlignment = xlCenter: .VerticalAlignment = xlCenter: End With
        Next bc
        For bc = 4 To 10
            wsD.Cells(r, bc).Borders.LineStyle = xlContinuous
        Next bc
        tR(i) = r: r = r + 2
    Next i
    ' Outside border for DETAIL table (B:J, from header row to last lot TOTAL row)
    Dim lastTotalRow As Long: lastTotalRow = tR(nLots)
    With wsD.Range(wsD.Cells(hdRow, 2), wsD.Cells(lastTotalRow, 10))
        .Borders(xlEdgeLeft).LineStyle = xlContinuous: .Borders(xlEdgeLeft).Weight = xlMedium
        .Borders(xlEdgeRight).LineStyle = xlContinuous: .Borders(xlEdgeRight).Weight = xlMedium
        .Borders(xlEdgeTop).LineStyle = xlContinuous: .Borders(xlEdgeTop).Weight = xlMedium
        .Borders(xlEdgeBottom).LineStyle = xlContinuous: .Borders(xlEdgeBottom).Weight = xlMedium
    End With
    ' Page setup for DETAIL PACKING LIST - A4 Portrait
    With wsD.PageSetup
        .PaperSize = xlPaperA4
        .Orientation = xlPortrait
        .PrintArea = wsD.Range(wsD.Cells(1, 1), wsD.Cells(lastTotalRow + 2, 10)).Address
        .LeftMargin = Application.InchesToPoints(0.2)
        .RightMargin = Application.InchesToPoints(0.2)
        .TopMargin = Application.InchesToPoints(0.3)
        .BottomMargin = Application.InchesToPoints(0.3)
        .HeaderMargin = Application.InchesToPoints(0.1)
        .FooterMargin = Application.InchesToPoints(0.1)
        .Zoom = False
        .FitToPagesWide = 1
        .FitToPagesTall = False
        .CenterHorizontally = True
    End With
    Dim fN As String: fN = "=": Dim fG As String: fG = "=": Dim fC As String: fC = "=": Dim fA As String: fA = "="
    For i = 1 To nLots
        If i > 1 Then fN = fN & "+": fG = fG & "+": fC = fC & "+": fA = fA & "+"
        fN = fN & "'DETAIL PACKING LIST'!E" & tR(i)
                fG = fG & "'DETAIL PACKING LIST'!F" & tR(i)
                fC = fC & "'DETAIL PACKING LIST'!D" & tR(i)
        fA = fA & "'DETAIL PACKING LIST'!E" & tR(i) & "*" & LP(i)
    Next i
    wsD.Cells(sR, 9).Value = fN: wsD.Cells(sR + 1, 9).Value = fG: wsD.Cells(sR + 2, 9).Value = fC
    Dim ws As Worksheet
    Set ws = ThisWorkbook.Sheets("PACKING LIST"): ws.Cells.Clear
    ws.Cells.Font.Size = 11: ws.Cells.Font.Name = "Arial"
    ws.Columns(1).ColumnWidth = 25: ws.Columns(2).ColumnWidth = 45: ws.Columns(3).ColumnWidth = 18: ws.Columns(4).ColumnWidth = 18: ws.Columns(5).ColumnWidth = 18
    ws.Range("A1:E1").Merge: ws.Cells(1, 1).Value = "HIEP LOI CO., LTD": ws.Cells(1, 1).Font.Bold = True: ws.Cells(1, 1).Font.Size = 22: ws.Cells(1, 1).HorizontalAlignment = xlCenter
    ws.Range("A2:E2").Merge: ws.Cells(2, 1).Value = "23A STREET NO 3, VIETNAM - SINGAPORE INDUSTRIAL PARK II": ws.Cells(2, 1).HorizontalAlignment = xlCenter
    ws.Range("A3:E3").Merge: ws.Cells(3, 1).Value = "BINH DUONG INDUSTRIAL - SERVICE - URBAN COMPLEX, BINH DUONG WARD, HO CHI MINH CITY, VIETNAM": ws.Cells(3, 1).HorizontalAlignment = xlCenter
    ws.Cells(4, 4).Value = "TEL: +84-274-3865 168"
    ws.Cells(5, 4).Value = "FAX: +84-274-3865 138"
    r = 7: ws.Range("A7:E7").Merge: ws.Cells(7, 1).Value = "PACKING LIST": ws.Cells(7, 1).Font.Size = 19: ws.Cells(7, 1).Font.Bold = True: ws.Cells(7, 1).Font.Underline = xlUnderlineStyleDouble: ws.Cells(7, 1).HorizontalAlignment = xlCenter
    r = 9: ws.Cells(r, 1).Value = "PACKING LIST NO.:": ws.Cells(r, 1).Font.Bold = True: ws.Cells(r, 2).Value = cNo: ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 4).Value = "DATE:": ws.Cells(r, 4).Font.Bold = True: ws.Cells(r, 5).NumberFormat = "@": ws.Cells(r, 5).Value = dDateLong: ws.Cells(r, 5).Font.Bold = True
    r = 11: ws.Cells(r, 1).Value = "Shipped by: HIEP LOI CO., LTD": ws.Cells(r, 1).Font.Bold = True
    r = 12: ws.Cells(r, 1).Value = "NO. 23A, STREET NO. 3, VIETNAM - SINGAPORE INDUSTRIAL PARK II,"
    r = 13: ws.Cells(r, 1).Value = "BINH DUONG INDUSTRIAL - SERVICE - URBAN COMPLEX, BINH DUONG WARD, HO CHI MINH CITY, VIETNAM"
    r = 15: ws.Cells(r, 1).Value = "Messrs: " & bN: ws.Cells(r, 1).Font.Bold = True
    r = 16: ws.Cells(r, 1).Value = bA
    r = 17: ws.Cells(r, 1).Value = "   TEL: " & bT & "       FAX: " & bF
    r = 19: ws.Cells(r, 1).Value = "From:": ws.Cells(r, 1).Font.Bold = True: ws.Cells(r, 3).Value = "To:": ws.Cells(r, 3).Font.Bold = True
    r = 20: ws.Cells(r, 2).Value = pFrom: ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).HorizontalAlignment = xlLeft: ws.Cells(r, 4).Value = pTo: ws.Cells(r, 4).Font.Bold = True
    r = 21
    Dim h: h = Array("Marks & Numbers", "Description of Goods", "No of Pkg (CARTONS)", "Net.W (KGS)", "Gross.W (KGS)")
    Dim plHdRow As Long: plHdRow = r
    For ci = 1 To 5: With ws.Cells(r, ci): .Value = h(ci - 1): .Font.Bold = True: .HorizontalAlignment = xlCenter: .VerticalAlignment = xlCenter: .WrapText = True: .Borders.LineStyle = xlContinuous: End With: Next ci: r = r + 1
    ' ===== UPDATED: Marks block - logic moi =====
    ' Truong hop 1: co N/M Pkg/No (F9 co gia tri):
    '   - O dong tren (dong 22): "N/M"
    '   - O dong duoi (dong 23): "Pkg/No:X"
    '   - KHONG hien C/NO (vi 2 o da day)
    ' Truong hop 2: khong co N/M (F9 trong):
    '   - O dong tren: "H.L"
    '   - O dong duoi: "C/NO:1-N" (neu khong an)
    ' Ca 2 o deu BOLD
    Dim marksLine1 As String, marksLine2 As String
    If showNMPkg Then
        marksLine1 = "N/M"
        marksLine2 = "Pkg/No:" & nmPkgVal
    Else
        marksLine1 = "H.L"
        marksLine2 = ""
        If Not hideCNO Then marksLine2 = "C/NO:1-" & mxC
    End If
    ws.Cells(r, 1).NumberFormat = "@"
    ws.Cells(r, 1).Value = marksLine1
    ws.Cells(r, 1).Font.Bold = True
    ws.Cells(r, 1).WrapText = True
    ws.Cells(r, 1).HorizontalAlignment = xlCenter
    ws.Cells(r, 1).VerticalAlignment = xlCenter
    ws.Range(ws.Cells(r, 2), ws.Cells(r + 1, 2)).Merge: ws.Cells(r, 2).Value = "100% POLYESTER YARN": ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).VerticalAlignment = xlCenter: ws.Cells(r, 2).HorizontalAlignment = xlCenter
    ws.Range(ws.Cells(r, 3), ws.Cells(r + 1, 5)).Merge: ws.Cells(r, 3).Value = sTerm: ws.Cells(r, 3).Font.Bold = True: ws.Cells(r, 3).VerticalAlignment = xlCenter: ws.Cells(r, 3).HorizontalAlignment = xlCenter
    ws.Cells(r + 1, 1).NumberFormat = "@"
    ws.Cells(r + 1, 1).Value = marksLine2
    ws.Cells(r + 1, 1).Font.Bold = True
    ws.Cells(r + 1, 1).WrapText = True
    ws.Cells(r + 1, 1).HorizontalAlignment = xlCenter
    ws.Cells(r + 1, 1).VerticalAlignment = xlCenter
    For ci = 1 To 5: ws.Cells(r, ci).Borders.LineStyle = xlContinuous: ws.Cells(r + 1, ci).Borders.LineStyle = xlContinuous: Next ci
    r = r + 2
    ' Lot rows
    For i = 1 To nLots
        ws.Cells(r, 2).Value = LN(i): ws.Cells(r, 3).Value = "='DETAIL PACKING LIST'!D" & tR(i): ws.Cells(r, 4).Value = "='DETAIL PACKING LIST'!E" & tR(i): ws.Cells(r, 4).NumberFormat = "#,##0.00": ws.Cells(r, 5).Value = "='DETAIL PACKING LIST'!F" & tR(i): ws.Cells(r, 5).NumberFormat = "#,##0.00"
        For ci = 1 To 5: ws.Cells(r, ci).Borders.LineStyle = xlContinuous: ws.Cells(r, ci).HorizontalAlignment = xlCenter: ws.Cells(r, ci).VerticalAlignment = xlCenter: Next ci: ws.Cells(r, 2).HorizontalAlignment = xlLeft: ws.Cells(r, 2).WrapText = True: r = r + 1
    Next i
    ' TOTAL row
    ws.Cells(r, 2).Value = "TOTAL:": ws.Cells(r, 3).Value = fC: ws.Cells(r, 4).Value = fN: ws.Cells(r, 4).NumberFormat = "#,##0.00": ws.Cells(r, 5).Value = fG: ws.Cells(r, 5).NumberFormat = "#,##0.00"
    For ci = 1 To 5: With ws.Cells(r, ci): .Font.Bold = True: .Borders.LineStyle = xlContinuous: .HorizontalAlignment = xlCenter: .VerticalAlignment = xlCenter: End With: Next ci
    r = r + 1
    ' Empty separator row (still inside table)
    r = r + 1
    ' Package / Net Weight / Gross Weight rows (inside same table, no inner borders)
    ws.Cells(r, 2).Value = "Package:": ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).HorizontalAlignment = xlRight: ws.Cells(r, 3).Value = fC: ws.Cells(r, 3).Font.Bold = True
    r = r + 1
    ws.Cells(r, 2).Value = "Net Weight:": ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).HorizontalAlignment = xlRight: ws.Cells(r, 3).Value = fN: ws.Cells(r, 3).Font.Bold = True: ws.Cells(r, 3).NumberFormat = "#,##0.00"
    r = r + 1
    ws.Cells(r, 2).Value = "Gross Weight:": ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).HorizontalAlignment = xlRight: ws.Cells(r, 3).Value = fG: ws.Cells(r, 3).Font.Bold = True: ws.Cells(r, 3).NumberFormat = "#,##0.00"
    ' Thick outside border for entire PACKING LIST table
    Dim plEndRow As Long: plEndRow = r
    With ws.Range(ws.Cells(plHdRow, 1), ws.Cells(plEndRow, 5))
        .Borders(xlEdgeLeft).LineStyle = xlContinuous: .Borders(xlEdgeLeft).Weight = xlMedium
        .Borders(xlEdgeRight).LineStyle = xlContinuous: .Borders(xlEdgeRight).Weight = xlMedium
        .Borders(xlEdgeTop).LineStyle = xlContinuous: .Borders(xlEdgeTop).Weight = xlMedium
        .Borders(xlEdgeBottom).LineStyle = xlContinuous: .Borders(xlEdgeBottom).Weight = xlMedium
    End With
    r = r + 3: ws.Cells(r, 4).Value = "HIEP LOI CO., LTD": ws.Cells(r, 4).Font.Bold = True
    Set ws = ThisWorkbook.Sheets("INVOICE"): ws.Cells.Clear
    ws.Cells.Font.Size = 11: ws.Cells.Font.Name = "Arial"
    ws.Columns(1).ColumnWidth = 25: ws.Columns(2).ColumnWidth = 45: ws.Columns(3).ColumnWidth = 18: ws.Columns(4).ColumnWidth = 18: ws.Columns(5).ColumnWidth = 18
    ws.Range("A1:E1").Merge: ws.Cells(1, 1).Value = "HIEP LOI CO., LTD": ws.Cells(1, 1).Font.Bold = True: ws.Cells(1, 1).Font.Size = 22: ws.Cells(1, 1).HorizontalAlignment = xlCenter
    ws.Range("A2:E2").Merge: ws.Cells(2, 1).Value = "23A STREET NO 3, VIETNAM - SINGAPORE INDUSTRIAL PARK II": ws.Cells(2, 1).HorizontalAlignment = xlCenter
    ws.Range("A3:E3").Merge: ws.Cells(3, 1).Value = "BINH DUONG INDUSTRIAL - SERVICE - URBAN COMPLEX, BINH DUONG WARD, HO CHI MINH CITY, VIETNAM": ws.Cells(3, 1).HorizontalAlignment = xlCenter
    ws.Cells(4, 4).Value = "TEL: +84-274-3865 168"
    ws.Cells(5, 4).Value = "FAX: +84-274-3865 138"
    r = 7: ws.Range("A7:E7").Merge: ws.Cells(7, 1).Value = "COMMERCIAL INVOICE": ws.Cells(7, 1).Font.Size = 19: ws.Cells(7, 1).Font.Bold = True: ws.Cells(7, 1).Font.Underline = xlUnderlineStyleDouble: ws.Cells(7, 1).HorizontalAlignment = xlCenter
    r = 9: ws.Cells(r, 1).Value = "INVOICE NO.:": ws.Cells(r, 1).Font.Bold = True: ws.Cells(r, 2).Value = cNo: ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 4).Value = "Date:": ws.Cells(r, 4).Font.Bold = True: ws.Cells(r, 5).NumberFormat = "@": ws.Cells(r, 5).Value = dDateLong: ws.Cells(r, 5).Font.Bold = True
    r = 11: ws.Cells(r, 1).Value = "Shipped by: HIEP LOI CO., LTD": ws.Cells(r, 1).Font.Bold = True
    r = 12: ws.Cells(r, 1).Value = "NO. 23A, STREET NO. 3, VIETNAM - SINGAPORE INDUSTRIAL PARK II,"
    r = 13: ws.Cells(r, 1).Value = "BINH DUONG INDUSTRIAL - SERVICE - URBAN COMPLEX, BINH DUONG WARD, HO CHI MINH CITY, VIETNAM"
    r = 15: ws.Cells(r, 1).Value = "Messrs: " & bN: ws.Cells(r, 1).Font.Bold = True
    r = 16: ws.Cells(r, 1).Value = bA
    r = 17: ws.Cells(r, 1).Value = "   TEL: " & bT & "       FAX: " & bF
    r = 19: ws.Cells(r, 1).Value = "From:": ws.Cells(r, 1).Font.Bold = True: ws.Cells(r, 3).Value = "To:": ws.Cells(r, 3).Font.Bold = True
    r = 20: ws.Cells(r, 2).Value = pFrom: ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).HorizontalAlignment = xlLeft: ws.Cells(r, 4).Value = pTo: ws.Cells(r, 4).Font.Bold = True
    r = 21
    h = Array("Marks & Numbers", "Description of Goods", "Quantity" & vbLf & "(KGS)", "Unit" & vbLf & "Price" & vbLf & "(USD)", "Amount" & vbLf & "(USD)")
    For ci = 1 To 5: With ws.Cells(r, ci): .Value = h(ci - 1): .Font.Bold = True: .HorizontalAlignment = xlCenter: .VerticalAlignment = xlCenter: .Borders.LineStyle = xlContinuous: .WrapText = True: End With: Next ci: r = r + 1
    ' ===== UPDATED: INVOICE Marks block - logic moi (HL hoac N/M, ca 2 line bold) =====
    ws.Cells(r, 1).NumberFormat = "@"
    ws.Cells(r, 1).Value = marksLine1
    ws.Cells(r, 1).Font.Bold = True
    ws.Cells(r, 1).WrapText = True
    ws.Cells(r, 1).HorizontalAlignment = xlCenter
    ws.Cells(r, 1).VerticalAlignment = xlCenter
    ws.Range(ws.Cells(r, 2), ws.Cells(r + 1, 2)).Merge: ws.Cells(r, 2).Value = "100% POLYESTER YARN": ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).VerticalAlignment = xlCenter: ws.Cells(r, 2).HorizontalAlignment = xlCenter
    ws.Range(ws.Cells(r, 3), ws.Cells(r + 1, 5)).Merge: ws.Cells(r, 3).Value = sTerm: ws.Cells(r, 3).Font.Bold = True: ws.Cells(r, 3).VerticalAlignment = xlCenter: ws.Cells(r, 3).HorizontalAlignment = xlCenter
    ws.Cells(r + 1, 1).NumberFormat = "@"
    ws.Cells(r + 1, 1).Value = marksLine2
    ws.Cells(r + 1, 1).Font.Bold = True
    ws.Cells(r + 1, 1).WrapText = True
    ws.Cells(r + 1, 1).HorizontalAlignment = xlCenter
    ws.Cells(r + 1, 1).VerticalAlignment = xlCenter
    For ci = 1 To 5: ws.Cells(r, ci).Borders.LineStyle = xlContinuous: ws.Cells(r + 1, ci).Borders.LineStyle = xlContinuous: Next ci
    r = r + 2
    For i = 1 To nLots
        ws.Cells(r, 2).Value = LN(i)
        ws.Cells(r, 3).Value = "='DETAIL PACKING LIST'!E" & tR(i): ws.Cells(r, 3).NumberFormat = "#,##0.00"
        ws.Cells(r, 4).Value = LP(i): ws.Cells(r, 4).NumberFormat = "#,##0.00"
        ws.Cells(r, 5).Value = "='DETAIL PACKING LIST'!E" & tR(i) & "*" & LP(i): ws.Cells(r, 5).NumberFormat = "#,##0.000"
        For ci = 1 To 5: ws.Cells(r, ci).Borders.LineStyle = xlContinuous: ws.Cells(r, ci).HorizontalAlignment = xlCenter: ws.Cells(r, ci).VerticalAlignment = xlCenter: Next ci: ws.Cells(r, 2).HorizontalAlignment = xlLeft: ws.Cells(r, 2).WrapText = True: r = r + 1
    Next i
    ws.Cells(r, 2).Value = "TOTAL:": ws.Cells(r, 2).Font.Bold = True
    ws.Cells(r, 3).Value = fN: ws.Cells(r, 3).NumberFormat = "#,##0.00"
    ws.Cells(r, 4).Value = "KGS"
    ws.Cells(r, 5).Value = fA: ws.Cells(r, 5).NumberFormat = "#,##0.00"
    For ci = 1 To 5: With ws.Cells(r, ci): .Font.Bold = True: .Borders.LineStyle = xlContinuous: .HorizontalAlignment = xlCenter: .VerticalAlignment = xlCenter: End With: Next ci
    r = r + 4: ws.Cells(r, 4).Value = "HIEP LOI CO., LTD": ws.Cells(r, 4).Font.Bold = True
    Set ws = ThisWorkbook.Sheets("SALES CONTRACT"): ws.Cells.Clear
    ws.Cells.Font.Size = 11: ws.Cells.Font.Name = "Arial"
    ws.Columns(1).ColumnWidth = 20: ws.Columns(2).ColumnWidth = 40: ws.Columns(3).ColumnWidth = 15: ws.Columns(4).ColumnWidth = 10: ws.Columns(5).ColumnWidth = 18: ws.Columns(6).ColumnWidth = 18
    ws.Range("A1:F1").Merge: ws.Cells(1, 1).Value = "SALES CONTRACT": ws.Cells(1, 1).Font.Size = 19: ws.Cells(1, 1).Font.Bold = True: ws.Cells(1, 1).Font.Underline = xlUnderlineStyleDouble: ws.Cells(1, 1).HorizontalAlignment = xlCenter
    r = 3: ws.Cells(r, 1).Value = "CONTRACT NO.:": ws.Cells(r, 1).Font.Bold = True: ws.Cells(r, 1).VerticalAlignment = xlCenter: ws.Cells(r, 2).Value = cNo: ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).VerticalAlignment = xlCenter: ws.Cells(r, 5).Value = "Date:": ws.Cells(r, 5).Font.Bold = True: ws.Cells(r, 5).VerticalAlignment = xlCenter: ws.Cells(r, 6).NumberFormat = "@": ws.Cells(r, 6).Value = dDateLong: ws.Cells(r, 6).Font.Bold = True: ws.Cells(r, 6).VerticalAlignment = xlCenter
    ws.Cells(4, 1).Value = "Party A:": ws.Cells(4, 1).Font.Bold = True: ws.Cells(4, 1).VerticalAlignment = xlCenter: ws.Cells(4, 2).Value = "HIEP LOI CO., LTD": ws.Cells(4, 2).Font.Bold = True: ws.Cells(4, 2).VerticalAlignment = xlCenter
    ws.Cells(5, 1).Value = "Address:": ws.Cells(5, 1).VerticalAlignment = xlCenter: ws.Cells(5, 2).Value = "No. 23A, Street No. 3, VSIP II, Binh Duong, HCMC, Vietnam": ws.Cells(5, 2).VerticalAlignment = xlCenter
    ws.Cells(6, 1).Value = "TEL:": ws.Cells(6, 1).VerticalAlignment = xlCenter: ws.Cells(6, 2).Value = "84-274-3865.168   FAX: 84-274-3865.138": ws.Cells(6, 2).VerticalAlignment = xlCenter
    ws.Cells(7, 1).Value = "Account:": ws.Cells(7, 1).VerticalAlignment = xlCenter: ws.Cells(7, 2).Value = "920.10.000.881.81": ws.Cells(7, 2).Font.Bold = True: ws.Cells(7, 2).VerticalAlignment = xlCenter
    ws.Cells(8, 1).Value = "Bank:": ws.Cells(8, 1).VerticalAlignment = xlCenter: ws.Cells(8, 2).Value = "FIRST COMMERCIAL BANK HCM, 76 Le Lai, D1, HCMC": ws.Cells(8, 2).Font.Bold = True: ws.Cells(8, 2).VerticalAlignment = xlCenter
    ws.Cells(9, 1).Value = "Represented:": ws.Cells(9, 1).VerticalAlignment = xlCenter: ws.Cells(9, 2).Value = "WU PEI YAO": ws.Cells(9, 2).Font.Bold = True: ws.Cells(9, 2).VerticalAlignment = xlCenter
    ws.Cells(10, 1).Value = "Hereinafter Called The Seller": ws.Cells(10, 1).Font.Italic = True: ws.Cells(10, 1).Font.Bold = True: ws.Cells(10, 1).VerticalAlignment = xlCenter
    ws.Cells(12, 1).Value = "Party B:": ws.Cells(12, 1).Font.Bold = True: ws.Cells(12, 1).VerticalAlignment = xlCenter: ws.Cells(12, 2).Value = bN: ws.Cells(12, 2).Font.Bold = True: ws.Cells(12, 2).VerticalAlignment = xlCenter
    ws.Cells(13, 1).Value = "Address:": ws.Cells(13, 1).VerticalAlignment = xlCenter: ws.Cells(13, 2).Value = bA: ws.Cells(13, 2).VerticalAlignment = xlCenter
    ws.Cells(14, 1).Value = "TEL:": ws.Cells(14, 1).VerticalAlignment = xlCenter: ws.Cells(14, 2).Value = bT & "   FAX: " & bF: ws.Cells(14, 2).VerticalAlignment = xlCenter
    ws.Cells(15, 1).Value = "Account:": ws.Cells(15, 1).VerticalAlignment = xlCenter: ws.Cells(15, 2).Value = bAc: ws.Cells(15, 2).Font.Bold = True: ws.Cells(15, 2).VerticalAlignment = xlCenter
    ws.Cells(16, 1).Value = "Bank:": ws.Cells(16, 1).VerticalAlignment = xlCenter: ws.Cells(16, 2).Value = bBk & ", " & bBA: ws.Cells(16, 2).Font.Bold = True: ws.Cells(16, 2).VerticalAlignment = xlCenter
    ws.Cells(17, 1).Value = "Represented:": ws.Cells(17, 1).VerticalAlignment = xlCenter: ws.Cells(17, 2).Value = bRp: ws.Cells(17, 2).Font.Bold = True: ws.Cells(17, 2).VerticalAlignment = xlCenter
    ws.Cells(18, 1).Value = "Hereinafter Called The Buyer": ws.Cells(18, 1).Font.Italic = True: ws.Cells(18, 1).Font.Bold = True: ws.Cells(18, 1).VerticalAlignment = xlCenter
    ws.Cells(19, 1).Value = "This contract is made between the buyer and the seller, where by the buyer agrees to buy and the seller": ws.Cells(19, 1).VerticalAlignment = xlCenter
    ws.Cells(20, 1).Value = "agrees to sell the under mentioned commodities according to the term and conditions stipulated as follow:": ws.Cells(20, 1).VerticalAlignment = xlCenter
    r = 21: ws.Cells(r, 1).Value = "Article1:": ws.Cells(r, 1).Font.Bold = True: ws.Cells(r, 1).Font.Underline = xlUnderlineStyleSingle: ws.Cells(r, 1).VerticalAlignment = xlCenter: ws.Cells(r, 2).Value = "Commodity- Quantity- Unit price- Amount": ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).VerticalAlignment = xlCenter
    r = 22: h = Array("MARKS.", "DESCRIPTION OF GOODS", "Q'TY", "UNIT", "U.PRICE(USD)", "AMOUNT(USD)")
    Dim scHdRow As Long: scHdRow = r
    For ci = 1 To 6: With ws.Cells(r, ci): .Value = h(ci - 1): .Font.Bold = True: .HorizontalAlignment = xlCenter: .VerticalAlignment = xlCenter: .WrapText = True: .Borders.LineStyle = xlContinuous: End With: Next ci
    r = r + 1
    ' ===== UPDATED: SALES CONTRACT Marks block - logic moi =====
    ws.Cells(r, 1).NumberFormat = "@"
    ws.Cells(r, 1).Value = marksLine1
    ws.Cells(r, 1).Font.Bold = True
    ws.Cells(r, 1).WrapText = True
    ws.Cells(r, 1).HorizontalAlignment = xlCenter
    ws.Cells(r, 1).VerticalAlignment = xlCenter
    ws.Range(ws.Cells(r, 2), ws.Cells(r + 1, 2)).Merge: ws.Cells(r, 2).Value = "100% Polyester yarn": ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).VerticalAlignment = xlCenter: ws.Cells(r, 2).HorizontalAlignment = xlCenter
    ws.Range(ws.Cells(r, 3), ws.Cells(r + 1, 6)).Merge: ws.Cells(r, 3).Value = sTerm: ws.Cells(r, 3).Font.Bold = True: ws.Cells(r, 3).VerticalAlignment = xlCenter: ws.Cells(r, 3).HorizontalAlignment = xlCenter
    ws.Cells(r + 1, 1).NumberFormat = "@"
    ws.Cells(r + 1, 1).Value = marksLine2
    ws.Cells(r + 1, 1).Font.Bold = True
    ws.Cells(r + 1, 1).WrapText = True
    ws.Cells(r + 1, 1).HorizontalAlignment = xlCenter
    ws.Cells(r + 1, 1).VerticalAlignment = xlCenter
    For ci = 1 To 6: ws.Cells(r, ci).Borders.LineStyle = xlContinuous: ws.Cells(r + 1, ci).Borders.LineStyle = xlContinuous: Next ci
    r = r + 2
    For i = 1 To nLots
        ws.Cells(r, 2).Value = LN(i): ws.Cells(r, 3).Value = "='DETAIL PACKING LIST'!E" & tR(i): ws.Cells(r, 4).Value = "KGS": ws.Cells(r, 5).Value = LP(i)
        ws.Cells(r, 6).Value = "='DETAIL PACKING LIST'!E" & tR(i) & "*" & LP(i): ws.Cells(r, 6).NumberFormat = "#,##0.00"
        For ci = 1 To 6: ws.Cells(r, ci).Borders.LineStyle = xlContinuous: ws.Cells(r, ci).HorizontalAlignment = xlCenter: ws.Cells(r, ci).VerticalAlignment = xlCenter: Next ci: ws.Cells(r, 2).HorizontalAlignment = xlLeft: ws.Cells(r, 2).WrapText = True: r = r + 1
    Next i
    ws.Cells(r, 2).Value = "TOTAL:": ws.Cells(r, 3).Value = fN: ws.Cells(r, 4).Value = "KGS": ws.Cells(r, 6).Value = fA: ws.Cells(r, 6).NumberFormat = "#,##0.00"
    For ci = 1 To 6: With ws.Cells(r, ci): .Font.Bold = True: .Borders.LineStyle = xlContinuous: .HorizontalAlignment = xlCenter: .VerticalAlignment = xlCenter: End With: Next ci
    ' Thick outside border for SALES CONTRACT table
    With ws.Range(ws.Cells(scHdRow, 1), ws.Cells(r, 6))
        .Borders(xlEdgeLeft).LineStyle = xlContinuous: .Borders(xlEdgeLeft).Weight = xlMedium
        .Borders(xlEdgeRight).LineStyle = xlContinuous: .Borders(xlEdgeRight).Weight = xlMedium
        .Borders(xlEdgeTop).LineStyle = xlContinuous: .Borders(xlEdgeTop).Weight = xlMedium
        .Borders(xlEdgeBottom).LineStyle = xlContinuous: .Borders(xlEdgeBottom).Weight = xlMedium
    End With
    r = r + 1
    ws.Cells(r, 1).Value = "Say:": ws.Cells(r, 1).Font.Bold = True: ws.Cells(r, 1).Font.Size = 12
    Dim sayRow As Long: sayRow = r
    ws.Range(ws.Cells(r, 2), ws.Cells(r, 6)).Merge
    ws.Cells(r, 2).NumberFormat = "@"
    ws.Cells(r, 2).Value = "SAY : (Chay macro UpdateSay sau khi nhap xong Net Weight)"
    ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).Font.Size = 12
    wsI.Cells(1, 10).Value = sayRow
    wsI.Cells(2, 10).Value = fA
    r = r + 1
    ' ===== UPDATED: Article 2,3,4 - dung noi dung tu INPUT (cot K) neu co =====
    ws.Cells(r, 1).Value = "Article 2:": ws.Cells(r, 1).Font.Bold = True: ws.Cells(r, 1).VerticalAlignment = xlTop
    ws.Cells(r, 2).Value = scArt2Title: ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).VerticalAlignment = xlTop
    r = r + 1
    r = WriteMultiLine(ws, r, 1, scArt2Body)
    r = r + 1
    ws.Cells(r, 1).Value = "Article 3:": ws.Cells(r, 1).Font.Bold = True: ws.Cells(r, 1).VerticalAlignment = xlTop
    ws.Cells(r, 2).Value = scArt3Title: ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).VerticalAlignment = xlTop
    r = r + 1
    r = WriteMultiLine(ws, r, 1, scArt3Body)
    r = r + 1
    ws.Cells(r, 1).Value = "Article 4:": ws.Cells(r, 1).Font.Bold = True: ws.Cells(r, 1).VerticalAlignment = xlTop
    ws.Cells(r, 2).Value = scArt4Title: ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).VerticalAlignment = xlTop
    r = r + 1
    r = WriteMultiLine(ws, r, 1, scArt4Body)
    r = r + 2: ws.Cells(r, 2).Value = "HIEP LOI CO., LTD": ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 4).Value = bN: ws.Cells(r, 4).Font.Bold = True
    Set ws = ThisWorkbook.Sheets("PHIEU XUAT KHO"): ws.Cells.Clear
    ws.Cells.Font.Size = 11: ws.Cells.Font.Name = "Arial"
    ' Column widths matching screenshot exactly
    ws.Columns(1).ColumnWidth = 5
    ws.Columns(2).ColumnWidth = 14
    ws.Columns(3).ColumnWidth = 50
    ws.Columns(4).ColumnWidth = 12
    ws.Columns(5).ColumnWidth = 12
    ws.Columns(6).ColumnWidth = 12
    ws.Columns(7).ColumnWidth = 18
    ws.Columns(8).ColumnWidth = 18
    Dim rr As Long
    ' ===== SHIPPER BOX: B4:E8 =====
    ws.Range("B4:E4").Merge: ws.Cells(4, 2).Value = "SHIPPER (SELLER)  : HIEP LOI CO., LTD": ws.Cells(4, 2).Font.Bold = True: ws.Cells(4, 2).VerticalAlignment = xlCenter
    ws.Range("B5:E5").Merge: ws.Cells(5, 2).Value = "TAX CODE:3701609885": ws.Cells(5, 2).VerticalAlignment = xlCenter
    ws.Range("B6:E6").Merge: ws.Cells(6, 2).Value = "ADDRESS: NO. 23A, STREET NO. 3, VIETNAM - SINGAPORE INDUSTRIAL PARK II, BINH DUONG": ws.Cells(6, 2).VerticalAlignment = xlCenter
    ws.Range("B7:E7").Merge: ws.Cells(7, 2).Value = "INDUSTRIAL - SERVICE - URBAN COMPLEX, BINH DUONG WARD, HO CHI MINH CITY, VIETNAM": ws.Cells(7, 2).VerticalAlignment = xlCenter
    ws.Range("B8:E8").Merge: ws.Cells(8, 2).Value = "TEL: +84-274-3865 168    FAX: +84-274-3865 138": ws.Cells(8, 2).VerticalAlignment = xlCenter
    ws.Range("B4:E8").Borders(xlEdgeLeft).LineStyle = xlContinuous: ws.Range("B4:E8").Borders(xlEdgeLeft).Weight = xlMedium
    ws.Range("B4:E8").Borders(xlEdgeRight).LineStyle = xlContinuous: ws.Range("B4:E8").Borders(xlEdgeRight).Weight = xlMedium
    ws.Range("B4:E8").Borders(xlEdgeTop).LineStyle = xlContinuous: ws.Range("B4:E8").Borders(xlEdgeTop).Weight = xlMedium
    ws.Range("B4:E8").Borders(xlEdgeBottom).LineStyle = xlContinuous: ws.Range("B4:E8").Borders(xlEdgeBottom).Weight = xlMedium
    ' ===== DELIVERY NOTE BOX: G4:H8 =====
    ws.Range("G4:H4").Merge
    ws.Cells(4, 7).Value = "DELIVERY NOTE": ws.Cells(4, 7).Font.Size = 19: ws.Cells(4, 7).Font.Bold = True: ws.Cells(4, 7).HorizontalAlignment = xlCenter: ws.Cells(4, 7).VerticalAlignment = xlCenter
    ws.Cells(5, 7).Value = "DELIVERY NOTE NO:": ws.Cells(5, 7).Font.Bold = True: ws.Cells(5, 7).VerticalAlignment = xlCenter
    ' ===== FIX: Format Text de giu nguyen so 0 dau cua delivery no =====
    ws.Cells(5, 8).NumberFormat = "@"
    ws.Cells(5, 8).Value = dNo: ws.Cells(5, 8).HorizontalAlignment = xlRight: ws.Cells(5, 8).VerticalAlignment = xlCenter
    ws.Cells(6, 7).Value = "DATE:": ws.Cells(6, 7).Font.Bold = True: ws.Cells(6, 7).VerticalAlignment = xlCenter
    ws.Cells(6, 8).NumberFormat = "@"
    ws.Cells(6, 8).Value = dDt: ws.Cells(6, 8).HorizontalAlignment = xlRight: ws.Cells(6, 8).VerticalAlignment = xlCenter
    For rr = 4 To 8: For ci = 7 To 8: ws.Cells(rr, ci).Borders.LineStyle = xlContinuous: Next ci: Next rr
    ws.Range("G4:H8").Borders(xlEdgeLeft).Weight = xlMedium
    ws.Range("G4:H8").Borders(xlEdgeRight).Weight = xlMedium
    ws.Range("G4:H8").Borders(xlEdgeTop).Weight = xlMedium
    ws.Range("G4:H8").Borders(xlEdgeBottom).Weight = xlMedium
    ' ===== DELIVER TO: B11:E16 =====
    ws.Range("B11:E11").Merge: ws.Cells(11, 2).Value = "DELIVER TO:": ws.Cells(11, 2).Font.Bold = True: ws.Cells(11, 2).VerticalAlignment = xlCenter
    ws.Range("B12:E12").Merge: ws.Cells(12, 2).Value = "Customer Name: " & dCu: ws.Cells(12, 2).VerticalAlignment = xlCenter
    ws.Range("B13:E13").Merge: ws.Cells(13, 2).Value = "TAX CODE: " & dTx: ws.Cells(13, 2).VerticalAlignment = xlCenter
    ws.Range("B14:E15").Merge: ws.Cells(14, 2).Value = "Customer Address:" & dAd: ws.Cells(14, 2).WrapText = True: ws.Cells(14, 2).VerticalAlignment = xlCenter
    ws.Range("B16:E16").Merge: ws.Cells(16, 2).Value = "Tel:" & wsI.Cells(27, 3).Text & "    FAX: " & wsI.Cells(27, 6).Text: ws.Cells(16, 2).VerticalAlignment = xlCenter
    ws.Range("B11:E16").Borders(xlEdgeLeft).LineStyle = xlContinuous: ws.Range("B11:E16").Borders(xlEdgeLeft).Weight = xlMedium
    ws.Range("B11:E16").Borders(xlEdgeRight).LineStyle = xlContinuous: ws.Range("B11:E16").Borders(xlEdgeRight).Weight = xlMedium
    ws.Range("B11:E16").Borders(xlEdgeTop).LineStyle = xlContinuous: ws.Range("B11:E16").Borders(xlEdgeTop).Weight = xlMedium
    ws.Range("B11:E16").Borders(xlEdgeBottom).LineStyle = xlContinuous: ws.Range("B11:E16").Borders(xlEdgeBottom).Weight = xlMedium
    ' ===== SHIPPED BY: G12:H16 =====
    ws.Range("G12:H12").Merge: ws.Cells(12, 7).Value = "Shipped by : HIEP LOI CO., LTD": ws.Cells(12, 7).Font.Bold = True: ws.Cells(12, 7).VerticalAlignment = xlCenter
    ws.Range("G13:H13").Merge
    ws.Range("G14:H14").Merge: ws.Cells(14, 7).Value = "Transport by:Truck": ws.Cells(14, 7).Font.Bold = True: ws.Cells(14, 7).VerticalAlignment = xlCenter
    ws.Range("G15:H16").Merge: ws.Cells(15, 7).Value = "LICENSE PLATES: " & dPl: ws.Cells(15, 7).Font.Bold = True: ws.Cells(15, 7).VerticalAlignment = xlCenter
    For rr = 12 To 16: For ci = 7 To 8: ws.Cells(rr, ci).Borders.LineStyle = xlContinuous: Next ci: Next rr
    ws.Range("G12:H16").Borders(xlEdgeLeft).Weight = xlMedium
    ws.Range("G12:H16").Borders(xlEdgeRight).Weight = xlMedium
    ws.Range("G12:H16").Borders(xlEdgeTop).Weight = xlMedium
    ws.Range("G12:H16").Borders(xlEdgeBottom).Weight = xlMedium
    ' ===== I. SHIPMENT DETAIL =====
    r = 19: ws.Cells(r, 2).Value = "I. SHIPMENT DETAIL": ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).Font.Underline = xlUnderlineStyleSingle: ws.Cells(r, 2).VerticalAlignment = xlCenter
    r = 20
    h = Array("NO", "Description of Goods", "PO NO.", "No of Pkg" & vbLf & "(Beam/carton)", "Quantity" & vbLf & "(KGS)", "Net.W" & vbLf & "(KGS)", "Gross.W" & vbLf & "(KGS)")
    Dim pxHdRow As Long: pxHdRow = r
    For ci = 2 To 8: With ws.Cells(r, ci): .Value = h(ci - 2): .Font.Bold = True: .HorizontalAlignment = xlCenter: .VerticalAlignment = xlCenter: .WrapText = True: .Borders.LineStyle = xlContinuous: End With: Next ci
    ws.Rows(r).RowHeight = 35: r = r + 1
    For i = 1 To nLots
        ws.Cells(r, 2).Value = i: ws.Cells(r, 2).HorizontalAlignment = xlCenter
        ws.Cells(r, 3).Value = LN(i): ws.Cells(r, 3).WrapText = True
        ' ===== FIX: PO NO format text de giu nguyen so 0 dau =====
        ws.Cells(r, 4).NumberFormat = "@"
        ws.Cells(r, 4).Value = dPO
        ws.Cells(r, 5).Value = "='DETAIL PACKING LIST'!D" & tR(i): ws.Cells(r, 5).NumberFormat = "#,##0"
        ws.Cells(r, 6).Value = "='DETAIL PACKING LIST'!E" & tR(i): ws.Cells(r, 6).NumberFormat = "#,##0.00"
        ws.Cells(r, 7).Value = "='DETAIL PACKING LIST'!E" & tR(i): ws.Cells(r, 7).NumberFormat = "#,##0.00"
        ws.Cells(r, 8).Value = "='DETAIL PACKING LIST'!F" & tR(i): ws.Cells(r, 8).NumberFormat = "#,##0.00"
        For ci = 2 To 8: ws.Cells(r, ci).Borders.LineStyle = xlContinuous: ws.Cells(r, ci).HorizontalAlignment = xlCenter: ws.Cells(r, ci).VerticalAlignment = xlCenter: Next ci
        ws.Cells(r, 3).HorizontalAlignment = xlLeft: r = r + 1
    Next i
    ' TOTAL row
    ws.Range("B" & r & ":D" & r).Merge: ws.Cells(r, 2).Value = "TOTAL (KGS)": ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).HorizontalAlignment = xlCenter
    ws.Cells(r, 5).Value = fC: ws.Cells(r, 6).Value = fN: ws.Cells(r, 7).Value = fN: ws.Cells(r, 8).Value = fG
    ws.Cells(r, 5).NumberFormat = "#,##0": ws.Cells(r, 6).NumberFormat = "#,##0.00": ws.Cells(r, 7).NumberFormat = "#,##0.00": ws.Cells(r, 8).NumberFormat = "#,##0.00"
    For ci = 2 To 8: With ws.Cells(r, ci): .Font.Bold = True: .Borders.LineStyle = xlContinuous: .HorizontalAlignment = xlCenter: .VerticalAlignment = xlCenter: End With: Next ci
    ' Thick outside border for PHIEU XUAT KHO table
    With ws.Range(ws.Cells(pxHdRow, 2), ws.Cells(r, 8))
        .Borders(xlEdgeLeft).LineStyle = xlContinuous: .Borders(xlEdgeLeft).Weight = xlMedium
        .Borders(xlEdgeRight).LineStyle = xlContinuous: .Borders(xlEdgeRight).Weight = xlMedium
        .Borders(xlEdgeTop).LineStyle = xlContinuous: .Borders(xlEdgeTop).Weight = xlMedium
        .Borders(xlEdgeBottom).LineStyle = xlContinuous: .Borders(xlEdgeBottom).Weight = xlMedium
    End With
    ' ===== SIGNATURES =====
    r = r + 3
    ws.Range("B" & r & ":C" & r).Merge: ws.Cells(r, 2).Value = "Warehouse keeper": ws.Cells(r, 2).Font.Bold = True: ws.Cells(r, 2).Font.Underline = xlUnderlineStyleSingle: ws.Cells(r, 2).HorizontalAlignment = xlCenter: ws.Cells(r, 2).VerticalAlignment = xlCenter
    ws.Cells(r, 4).Value = "Prepared by": ws.Cells(r, 4).Font.Bold = True: ws.Cells(r, 4).Font.Underline = xlUnderlineStyleSingle: ws.Cells(r, 4).HorizontalAlignment = xlCenter: ws.Cells(r, 4).VerticalAlignment = xlCenter
    ws.Cells(r, 6).Value = "Deliverer": ws.Cells(r, 6).Font.Bold = True: ws.Cells(r, 6).Font.Underline = xlUnderlineStyleSingle: ws.Cells(r, 6).HorizontalAlignment = xlCenter: ws.Cells(r, 6).VerticalAlignment = xlCenter
    ws.Cells(r, 8).Value = "Receiver": ws.Cells(r, 8).Font.Bold = True: ws.Cells(r, 8).Font.Underline = xlUnderlineStyleSingle: ws.Cells(r, 8).HorizontalAlignment = xlCenter: ws.Cells(r, 8).VerticalAlignment = xlCenter
    ' ===== NEW: Tao sheet tieng Dai Loan (首頁) de gui cho ben Dai Loan =====
    Call GenerateTaiwanSheet
    Application.Calculation = xlCalculationAutomatic: Application.ScreenUpdating = True
    wsD.Activate
    MsgBox "Da tao xong! Nhap Net/Gross Weight vao o vang trong Detail Packing List." & vbCrLf & "Sau khi nhap xong, chay macro UpdateSay de cap nhat dong SAY." & vbCrLf & "Sheet tieng Dai Loan (首頁) cung da duoc tao - co the chay rieng macro GenerateTaiwanSheet de tao lai.", vbInformation
End Sub

' ===== NEW SUB: Tao sheet tieng Dai Loan (首頁) - gui cho doi tac Dai Loan =====
' Sheet nay dua tren data tu INPUT va DETAIL PACKING LIST de tao 1 bang tieng Trung phon the
' Co the chay doc lap sau khi GenerateAll da chay xong (vi can DETAIL PACKING LIST co data)
Sub GenerateTaiwanSheet()
    Application.ScreenUpdating = False
    Application.Calculation = xlCalculationManual
    Dim wsI As Worksheet: Set wsI = ThisWorkbook.Sheets("INPUT")
    Dim wsD As Worksheet: Set wsD = ThisWorkbook.Sheets("DETAIL PACKING LIST")
    ' Dem so lo
    Dim nLots As Long: nLots = 0
    Dim i As Long
    For i = 31 To 40
        If Trim(wsI.Cells(i, 2).Value) <> "" Then nLots = nLots + 1
    Next i
    If nLots = 0 Then
        MsgBox "Chua nhap lo hang nao trong INPUT!", vbExclamation
        Application.Calculation = xlCalculationAutomatic
        Application.ScreenUpdating = True
        Exit Sub
    End If
    ' Doc cac thong tin tu INPUT
    Dim cNo As String: cNo = Trim(CStr(wsI.Range("F6").Value))
    Dim dDateMain As String, dDateGo As String, dDatePack As String
    ' Ngay chinh (chinh giua header) - tu C6 (Ngay chung tu)
    If IsDate(wsI.Range("C6").Value) Then
        dDateMain = Format(wsI.Range("C6").Value, "yyyy") & ChrW(24180) & Format(wsI.Range("C6").Value, "m") & ChrW(26376) & Format(wsI.Range("C6").Value, "d") & ChrW(26085)
        dDateGo = Format(wsI.Range("C6").Value, "yyyy") & ChrW(24180) & " " & Format(wsI.Range("C6").Value, "mm") & " " & ChrW(26376) & " " & Format(wsI.Range("C6").Value, "dd") & " " & ChrW(26085)
    Else
        dDateMain = ""
        dDateGo = ""
    End If
    ' Ngay dong hang (裝櫃) - tu C10
    If IsDate(wsI.Range("C10").Value) Then
        dDatePack = Format(wsI.Range("C10").Value, "yyyy") & ChrW(24180) & " " & Format(wsI.Range("C10").Value, "mm") & " " & ChrW(26376) & " " & Format(wsI.Range("C10").Value, "dd") & " " & ChrW(26085)
    Else
        dDatePack = ""
    End If
    ' Container No (櫃號) - tu F8, Seal No (封條) - tu C9
    Dim contNo As String: contNo = Trim(CStr(wsI.Range("F8").Value))
    Dim sealNo As String: sealNo = Trim(CStr(wsI.Range("C9").Value))
    ' Doc data cac lo (giong logic GenerateAll)
    Dim LN(1 To 10) As String, LC(1 To 10) As String, LCN(1 To 10) As String
    Dim LP(1 To 10) As Double, LB(1 To 10) As String, LCo(1 To 10) As String
    Dim LR(1 To 10) As String, LW(1 To 10) As Double
    Dim idx As Long: idx = 0
    For i = 31 To 40
        If Trim(wsI.Cells(i, 2).Value) <> "" Then
            idx = idx + 1
            LN(idx) = CStr(wsI.Cells(i, 2).Value): LC(idx) = CStr(wsI.Cells(i, 3).Value)
            LCN(idx) = CStr(wsI.Cells(i, 4).Value): LP(idx) = Val(wsI.Cells(i, 5).Value)
            LB(idx) = CStr(wsI.Cells(i, 6).Value): LCo(idx) = CStr(wsI.Cells(i, 7).Value)
            LR(idx) = wsI.Cells(i, 8).Text: LW(idx) = Val(wsI.Cells(i, 9).Value)
        End If
    Next i
    ' Dem so thung moi lo (tu carton range)
    Dim lCC(1 To 10) As Long
    For i = 1 To nLots
        Dim totalC As Long: totalC = 0
        Dim pts() As String: pts = Split(LR(i), ",")
        Dim p As Long
        For p = 0 To UBound(pts)
            Dim rg As String: rg = Trim(pts(p))
            If InStr(rg, "-") > 0 Then
                Dim rp() As String: rp = Split(rg, "-")
                Dim s As Long: s = Val(Trim(rp(0)))
                Dim e As Long: e = Val(Trim(rp(1)))
                totalC = totalC + (e - s + 1)
            ElseIf rg <> "" Then
                totalC = totalC + 1
            End If
        Next p
        lCC(i) = totalC
    Next i
    ' Tim hang TOTAL cua tung lo trong DETAIL PACKING LIST de lay Net/Gross weight
    ' Logic: tR(i) = hang TOTAL cua lot i (tinh lai theo logic GenerateAll)
    Dim tR(1 To 10) As Long
    Dim curR As Long: curR = 8 ' hd row + 1 (hdRow = 8 trong DETAIL PACKING LIST sau khi tao - tinh tu thong tin header)
    ' Cach an toan hon: scan DETAIL PACKING LIST tim cac dong "TOTAL" - moi lo co 1 hang TOTAL
    Dim totFound As Long: totFound = 0
    Dim scanR As Long
    For scanR = 1 To wsD.UsedRange.Rows.Count
        If Trim(CStr(wsD.Cells(scanR, 2).Value)) = "TOTAL" Then
            totFound = totFound + 1
            If totFound <= nLots Then tR(totFound) = scanR
        End If
    Next scanR
    If totFound < nLots Then
        MsgBox "Chua tim du cac hang TOTAL trong DETAIL PACKING LIST. Vui long chay GenerateAll truoc!", vbExclamation
        Application.Calculation = xlCalculationAutomatic
        Application.ScreenUpdating = True
        Exit Sub
    End If
    ' ===== Tao/Lay sheet 首頁 =====
    Dim wsT As Worksheet
    Dim shName As String: shName = ChrW(39318) & ChrW(38913) ' 首頁
    Dim exists As Boolean: exists = False
    Dim sh As Worksheet
    For Each sh In ThisWorkbook.Sheets
        If sh.Name = shName Then exists = True: Exit For
    Next sh
    If exists Then
        Set wsT = ThisWorkbook.Sheets(shName)
        wsT.Cells.Clear
    Else
        Set wsT = ThisWorkbook.Sheets.Add(After:=ThisWorkbook.Sheets(ThisWorkbook.Sheets.Count))
        wsT.Name = shName
    End If
    wsT.Cells.Font.Size = 12: wsT.Cells.Font.Name = "Arial"
    ' Column widths (theo mau)
    wsT.Columns(1).ColumnWidth = 6      ' A: 序號
    wsT.Columns(2).ColumnWidth = 13     ' B: 品名
    wsT.Columns(3).ColumnWidth = 18     ' C: 批號
    wsT.Columns(4).ColumnWidth = 14     ' D: 打包帶
    wsT.Columns(5).ColumnWidth = 17     ' E: 管色/規格
    wsT.Columns(6).ColumnWidth = 12     ' F: 淨重
    wsT.Columns(7).ColumnWidth = 12     ' G: 毛重
    wsT.Columns(8).ColumnWidth = 14     ' H: 編號
    wsT.Columns(9).ColumnWidth = 9      ' I: 箱數
    wsT.Columns(10).ColumnWidth = 13    ' J: 管重(公斤)
    ' ===== ROW 1: Tieu de cong ty (越南協利撚線有限公司) - merge D1:F1 =====
    wsT.Range("D1:F1").Merge
    With wsT.Cells(1, 4)
        .Value = ChrW(36234) & ChrW(21335) & ChrW(21332) & ChrW(21033) & ChrW(25754) & ChrW(32218) & ChrW(26377) & ChrW(38480) & ChrW(20844) & ChrW(21496) ' 越南協利撚線有限公司
        .Font.Bold = True
        .Font.Size = 22
        .HorizontalAlignment = xlCenter
        .VerticalAlignment = xlCenter
    End With
    wsT.Rows(1).RowHeight = 32
    ' ===== ROW 2: 走船 - Ngay chinh - 裝櫃 =====
    ' B2: 走船:
    wsT.Cells(2, 2).Value = ChrW(36208) & ChrW(33337) & ":" ' 走船:
    wsT.Cells(2, 2).Font.Size = 12
    wsT.Cells(2, 2).HorizontalAlignment = xlRight
    wsT.Cells(2, 2).VerticalAlignment = xlCenter
    ' C2: ngay 走船 = ngay chung tu (C6 INPUT)
    wsT.Cells(2, 3).NumberFormat = "@"
    wsT.Cells(2, 3).Value = dDateGo
    wsT.Cells(2, 3).HorizontalAlignment = xlLeft
    wsT.Cells(2, 3).VerticalAlignment = xlCenter
    ' D2:E2 - Ngay chinh (giua header)
    wsT.Range("D2:F2").Merge
    With wsT.Cells(2, 4)
        .Value = dDateMain
        .Font.Size = 18
        .HorizontalAlignment = xlCenter
        .VerticalAlignment = xlCenter
    End With
    ' I2: 裝櫃:
    wsT.Cells(2, 9).Value = ChrW(35037) & ChrW(27331) & ":" ' 裝櫃:
    wsT.Cells(2, 9).HorizontalAlignment = xlRight
    wsT.Cells(2, 9).VerticalAlignment = xlCenter
    ' J2: ngay dong hang
    wsT.Cells(2, 10).NumberFormat = "@"
    wsT.Cells(2, 10).Value = dDatePack
    wsT.Cells(2, 10).HorizontalAlignment = xlLeft
    wsT.Cells(2, 10).VerticalAlignment = xlCenter
    wsT.Rows(2).RowHeight = 28
    ' ===== ROW 4: HEADER bang =====
    Dim hdRow As Long: hdRow = 4
    Dim hd: hd = Array( _
        ChrW(24207) & ChrW(34399), _
        ChrW(21697) & ChrW(21517), _
        ChrW(25209) & ChrW(34399), _
        ChrW(25171) & ChrW(21253) & ChrW(24118), _
        ChrW(31649) & ChrW(33394) & "/" & ChrW(35215) & ChrW(26684), _
        ChrW(28136) & ChrW(37325), _
        ChrW(27611) & ChrW(37325), _
        ChrW(32232) & ChrW(34399), _
        ChrW(31665) & ChrW(25976), _
        ChrW(31649) & ChrW(37325) & "(" & ChrW(20844) & ChrW(26020) & ")" _
    )
    Dim ci As Long
    For ci = 1 To 10
        With wsT.Cells(hdRow, ci)
            .Value = hd(ci - 1)
            .Font.Bold = True
            .HorizontalAlignment = xlCenter
            .VerticalAlignment = xlCenter
            .WrapText = True
            .Borders.LineStyle = xlContinuous
        End With
    Next ci
    wsT.Rows(hdRow).RowHeight = 30
    ' ===== ROWS 5+: Data tung lo =====
    Dim r As Long: r = hdRow + 1
    For i = 1 To nLots
        ' A: 序號 (STT)
        wsT.Cells(r, 1).Value = i
        ' B: 品名 (LCN - ten tieng Hoa)
        wsT.Cells(r, 2).Value = LCN(i)
        wsT.Cells(r, 2).WrapText = True
        ' C: 批號 (item code)
        wsT.Cells(r, 3).NumberFormat = "@"
        wsT.Cells(r, 3).Value = LC(i)
        ' D: 打包帶 (color belt)
        wsT.Cells(r, 4).Value = LB(i)
        ' E: 管色/規格 (color cone)
        wsT.Cells(r, 5).Value = LCo(i)
        ' F: 淨重 (Net weight) - lay tu DETAIL PACKING LIST cot E
        wsT.Cells(r, 6).Value = "='DETAIL PACKING LIST'!E" & tR(i)
        wsT.Cells(r, 6).NumberFormat = "#,##0.00"
        ' G: 毛重 (Gross weight) - lay tu DETAIL PACKING LIST cot F
        wsT.Cells(r, 7).Value = "='DETAIL PACKING LIST'!F" & tR(i)
        wsT.Cells(r, 7).NumberFormat = "#,##0.00"
        ' H: 編號 (Carton range)
        wsT.Cells(r, 8).NumberFormat = "@"
        wsT.Cells(r, 8).Value = "(" & LR(i) & ")"
        ' I: 箱數 (so thung)
        wsT.Cells(r, 9).Value = lCC(i)
        ' J: 管重 (weight/cone)
        wsT.Cells(r, 10).Value = LW(i)
        wsT.Cells(r, 10).NumberFormat = "0.00"
        ' Format/border tat ca o
        For ci = 1 To 10
            With wsT.Cells(r, ci)
                .Borders.LineStyle = xlContinuous
                .HorizontalAlignment = xlCenter
                .VerticalAlignment = xlCenter
            End With
        Next ci
        wsT.Rows(r).RowHeight = 22
        r = r + 1
    Next i
    ' ===== Dong tong: 合計 =====
    Dim totalRow As Long: totalRow = r
    ' Merge A:E cho text 合計
    wsT.Range(wsT.Cells(r, 1), wsT.Cells(r, 5)).Merge
    With wsT.Cells(r, 1)
        .Value = ChrW(21512) & ChrW(35336) & " :" ' 合計 :
        .Font.Bold = True
        .HorizontalAlignment = xlCenter
        .VerticalAlignment = xlCenter
    End With
    ' F: tong Net weight
    wsT.Cells(r, 6).Value = "=SUM(F" & (hdRow + 1) & ":F" & (totalRow - 1) & ")"
    wsT.Cells(r, 6).NumberFormat = "#,##0.00"
    ' G: tong Gross weight
    wsT.Cells(r, 7).Value = "=SUM(G" & (hdRow + 1) & ":G" & (totalRow - 1) & ")"
    wsT.Cells(r, 7).NumberFormat = "#,##0.00"
    ' H: trong
    ' I: tong so thung
    wsT.Cells(r, 9).Value = "=SUM(I" & (hdRow + 1) & ":I" & (totalRow - 1) & ")"
    ' Format border + bold
    For ci = 1 To 10
        With wsT.Cells(r, ci)
            .Font.Bold = True
            .Borders.LineStyle = xlContinuous
            .HorizontalAlignment = xlCenter
            .VerticalAlignment = xlCenter
        End With
    Next ci
    wsT.Rows(r).RowHeight = 25
    r = r + 1
    ' ===== Dong 實際數量 (so luong thuc te) =====
    Dim actualRow As Long: actualRow = r
    wsT.Cells(r, 5).Value = ChrW(23526) & ChrW(38555) & ChrW(25976) & ChrW(37327) & " :" ' 實際數量 :
    wsT.Cells(r, 5).Font.Bold = True
    wsT.Cells(r, 5).HorizontalAlignment = xlRight
    wsT.Cells(r, 5).VerticalAlignment = xlCenter
    wsT.Cells(r, 6).Value = "=F" & totalRow
    wsT.Cells(r, 6).NumberFormat = "#,##0.00"
    wsT.Cells(r, 6).Font.Bold = True
    wsT.Cells(r, 6).HorizontalAlignment = xlCenter
    wsT.Cells(r, 7).Value = "=G" & totalRow
    wsT.Cells(r, 7).NumberFormat = "#,##0.00"
    wsT.Cells(r, 7).Font.Bold = True
    wsT.Cells(r, 7).HorizontalAlignment = xlCenter
    wsT.Rows(r).RowHeight = 22
    r = r + 2
    ' ===== Outside border thick cho bang chinh (header -> total row) =====
    With wsT.Range(wsT.Cells(hdRow, 1), wsT.Cells(totalRow, 10))
        .Borders(xlEdgeLeft).LineStyle = xlContinuous: .Borders(xlEdgeLeft).Weight = xlMedium
        .Borders(xlEdgeRight).LineStyle = xlContinuous: .Borders(xlEdgeRight).Weight = xlMedium
        .Borders(xlEdgeTop).LineStyle = xlContinuous: .Borders(xlEdgeTop).Weight = xlMedium
        .Borders(xlEdgeBottom).LineStyle = xlContinuous: .Borders(xlEdgeBottom).Weight = xlMedium
    End With
    ' ===== Phan 備註欄 (Ghi chu) - 櫃號 va 封條 =====
    Dim noteRow As Long: noteRow = r
    wsT.Cells(r, 2).Value = ChrW(20633) & ChrW(35387) & ChrW(27396) & " :" ' 備註欄 :
    wsT.Cells(r, 2).Font.Bold = True
    wsT.Cells(r, 2).VerticalAlignment = xlCenter
    r = r + 1
    ' 櫃號 (Container No)
    wsT.Cells(r, 3).Value = ChrW(27331) & ChrW(34399) & ": " & contNo ' 櫃號:
    wsT.Cells(r, 3).VerticalAlignment = xlCenter
    r = r + 1
    ' 封條 (Seal No)
    wsT.Cells(r, 3).Value = ChrW(23553) & ChrW(26781) & ": " & sealNo ' 封條:
    wsT.Cells(r, 3).VerticalAlignment = xlCenter
    ' 筆記 (Notes) - dat o cot F cung dong voi 封條
    wsT.Cells(r, 6).Value = ChrW(31558) & ChrW(35352) & ":" ' 筆記:
    wsT.Cells(r, 6).Font.Bold = True
    wsT.Cells(r, 6).HorizontalAlignment = xlRight
    wsT.Cells(r, 6).VerticalAlignment = xlCenter
    ' Page setup A4 ngang
    With wsT.PageSetup
        .PaperSize = xlPaperA4
        .Orientation = xlLandscape
        .PrintArea = wsT.Range(wsT.Cells(1, 1), wsT.Cells(r + 2, 10)).Address
        .LeftMargin = Application.InchesToPoints(0.3)
        .RightMargin = Application.InchesToPoints(0.3)
        .TopMargin = Application.InchesToPoints(0.4)
        .BottomMargin = Application.InchesToPoints(0.4)
        .HeaderMargin = Application.InchesToPoints(0.2)
        .FooterMargin = Application.InchesToPoints(0.2)
        .Zoom = False
        .FitToPagesWide = 1
        .FitToPagesTall = 1
        .CenterHorizontally = True
    End With
    Application.Calculation = xlCalculationAutomatic
    Application.ScreenUpdating = True
End Sub


' ===== HELPER: Ghi noi dung nhieu dong vao sheet, moi line tach bang vbLf =====
Private Function WriteMultiLine(ws As Worksheet, startRow As Long, col As Long, txt As String) As Long
    If txt = "" Then
        WriteMultiLine = startRow
        Exit Function
    End If
    ' Chuan hoa dau xuong dong
    Dim s As String: s = Replace(txt, vbCrLf, vbLf)
    s = Replace(s, vbCr, vbLf)
    Dim lines() As String: lines = Split(s, vbLf)
    Dim k As Long
    For k = 0 To UBound(lines)
        ws.Cells(startRow + k, col).Value = lines(k)
        ws.Cells(startRow + k, col).VerticalAlignment = xlTop
    Next k
    WriteMultiLine = startRow + UBound(lines) + 1
End Function

' ===== HELPER: Bu so 0 dau cho cell, dua tren do dai mong muon =====
' Logic:
'  - Neu padLen <= 0 -> giu nguyen text Excel hien thi
'  - Neu cell la so VA padLen > 0 -> bu so 0 dau cho du do dai
Private Function PadLeadingZeros(c As Range, padLen As Long) As String
    Dim t As String: t = Trim(c.Text)
    If t = "" Then PadLeadingZeros = "": Exit Function
    If padLen <= 0 Then PadLeadingZeros = t: Exit Function
    If IsNumeric(t) Then
        Dim cleanT As String: cleanT = Replace(t, ",", "")
        cleanT = Replace(cleanT, " ", "")
        If Len(cleanT) < padLen Then
            PadLeadingZeros = String(padLen - Len(cleanT), "0") & cleanT
        Else
            PadLeadingZeros = cleanT
        End If
    Else
        PadLeadingZeros = t
    End If
End Function

Sub UpdateSay()
    Dim wsI As Worksheet: Set wsI = ThisWorkbook.Sheets("INPUT")
    Dim wsSC As Worksheet: Set wsSC = ThisWorkbook.Sheets("SALES CONTRACT")
    Dim sayRow As Long: sayRow = CLng(wsI.Cells(1, 10).Value)
    If sayRow = 0 Then MsgBox "Hay chay GenerateAll truoc!": Exit Sub
    Dim fA As String: fA = CStr(wsI.Cells(2, 10).Value)
    Dim totalVal As Double: totalVal = Application.Evaluate(fA)
    wsSC.Cells(sayRow, 2).NumberFormat = "@"
    wsSC.Cells(sayRow, 2).Value = "SAY : " & UCase(SpellDollars(totalVal))
    wsSC.Cells(sayRow, 2).Font.Bold = True: wsSC.Cells(sayRow, 2).Font.Size = 12
    MsgBox "Da cap nhat dong SAY!", vbInformation
End Sub

Private Function SpellDollars(ByVal amt As Double) As String
    Dim d As Long: d = Int(amt)
    Dim c As Long: c = Int((amt - d) * 100 + 0.5)
    Dim s As String: s = SpellNumber(d) & " DOLLARS"
    If c > 0 Then s = s & " AND " & SpellNumber(c) & " CENTS"
    SpellDollars = s & " ONLY"
End Function

Private Function SpellNumber(ByVal n As Long) As String
    Dim ones: ones = Array("", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE", _
        "TEN", "ELEVEN", "TWELVE", "THIRTEEN", "FOURTEEN", "FIFTEEN", "SIXTEEN", "SEVENTEEN", "EIGHTEEN", "NINETEEN")
    Dim tens: tens = Array("", "", "TWENTY", "THIRTY", "FORTY", "FIFTY", "SIXTY", "SEVENTY", "EIGHTY", "NINETY")
    If n = 0 Then SpellNumber = "ZERO": Exit Function
    Dim s As String: s = ""
    If n >= 1000000 Then s = s & SpellNumber(Int(n / 1000000)) & " MILLION ": n = n Mod 1000000
    If n >= 1000 Then s = s & SpellNumber(Int(n / 1000)) & " THOUSAND ": n = n Mod 1000
    If n >= 100 Then s = s & ones(Int(n / 100)) & " HUNDRED ": n = n Mod 100
    If n >= 20 Then s = s & tens(Int(n / 10)) & " ": n = n Mod 10
    If n >= 1 Then s = s & ones(n) & " "
    SpellNumber = Trim(s)
End Function
