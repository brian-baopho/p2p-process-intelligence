# Ghi chú học tập: hiểu và bảo vệ từng phần của dự án

Tài liệu này giúp bạn tự giải thích dự án bằng lời của mình. Đọc theo thứ tự. Cuối mỗi phần có
câu tự kiểm tra; trả lời được mà không nhìn code thì phần đó đã "thuộc về bạn".

## 1. Bài toán kinh doanh

Một tập đoàn sơn đa quốc gia mua hàng qua ERP (giống SAP). Quy trình **Purchase-to-Pay (P2P)**:

```
Yêu cầu mua (PR) → Đơn mua hàng (PO) → Nhận hàng (GR) → Nhận hóa đơn (IR) → Thanh toán (Clear Invoice)
```

Chủ quy trình hỏi ba loại câu: **tuân thủ** (có làm đúng quy tắc không), **hiệu quả** (mất bao
lâu, làm lại bao nhiêu), **rủi ro** (ai có thể gian lận).

**Tự kiểm tra:** Kể 5 bước của P2P và mỗi bước ai làm (người đặt hàng, kho, kế toán phải trả).

## 2. Event log và process mining

- **Event log** = bảng sự kiện, mỗi dòng có 3 thứ bắt buộc: **case ID** (cái gì đi qua quy
  trình), **activity** (bước nào), **timestamp** (khi nào). Ở đây có thêm **resource** (ai làm).
- Trong BPI 2019, **case = một dòng hàng của đơn mua** (số PO + số item), không phải cả đơn.
  Vì thế có 251.734 case nhưng chỉ 76.349 đơn.
- **Process mining** = dùng event log để thấy quy trình thật đang chạy thế nào, thay vì quy
  trình trên giấy.
- **Variant** = chuỗi các bước của một case theo thời gian. Mình gộp bước lặp liền nhau
  (A, B, B, C → A, B, C), vì một hợp đồng thuê nhà có 12 lần nhận hàng mỗi tháng nhưng vẫn là
  "cùng một kiểu đi".
- **Directly-follows graph (DFG)** = bản đồ quy trình: mũi tên A → B nghĩa là B xảy ra ngay
  sau A trong cùng case. Độ dày = số lần, nhãn = thời gian chờ trung vị.

**Tự kiểm tra:** Vì sao 7.415 variant mà chỉ 38 variant đã chiếm 80% case? Điều đó nói gì về
việc chuẩn hóa quy trình?

## 3. Bốn luồng đối chiếu (matching)

| Luồng | Cờ GR-based IV | Cờ Goods Receipt | Ý nghĩa |
|---|---|---|---|
| 3-way, hóa đơn sau GR | true | true | Phải nhận hàng trước, rồi mới nhập hóa đơn |
| 3-way, hóa đơn trước GR | false | true | Hóa đơn được nhập trước, nhưng **bị chặn thanh toán** đến khi nhận hàng |
| 2-way | false | false | Không cần nhận hàng, chỉ so hóa đơn với PO |
| Consignment | false | true | Hàng ký gửi, hóa đơn xử lý ở quy trình khác |

**3-way match** = so 3 con số: giá trị trên PO, giá trị nhận hàng, giá trị hóa đơn. Đây là
kiểm soát chuẩn của phòng mua hàng.

**Tự kiểm tra:** Vì sao "thanh toán trước khi nhận hàng" là lỗi nặng ở luồng 3-way nhưng không
áp dụng cho 2-way?

## 4. Bốn câu hỏi tuân thủ và cách mình đo

1. **Hóa đơn trước đơn hàng** (`invoice_before_po`): ngày `Vendor creates invoice` sớm hơn
   `Create Purchase Order Item`. Nghĩa là mua trước, làm PO sau để trả tiền ("maverick buying").
2. **Trả tiền trước khi nhận hàng** (`paid_before_goods_receipt`): với luồng 3-way, lần
   `Clear Invoice` đầu tiên sớm hơn lần `Record Goods Receipt` đầu tiên, hoặc không có GR nào.
3. **Phân tách nhiệm vụ (Segregation of Duties, SoD)**: cùng một **người thật** làm cả hai bước
   phải tách nhau trên cùng một item. 4 quy tắc nằm trong `dbt/seeds/sod_rules.csv`.
   Tài khoản `batch_xx` là hệ thống tự động nên không tính (ADR 0005).
4. **Làm lại (rework)**: item có ít nhất một bước sửa, hủy, đảo (đổi giá, đổi số lượng, hủy
   hóa đơn...). Danh sách nằm trong `activity_catalog.csv` cột `is_rework`.

**Item "sạch" (straight-through)** = đã thanh toán VÀ không dính lỗi nào trong 4 lỗi trên.

**Tự kiểm tra:** Một item mà người tạo PO là `batch_02` và người nhận hàng cũng là `batch_02`
có vi phạm SoD không? Vì sao? (Xem kịch bản C11 trong fixture.)

## 5. Kiến trúc kỹ thuật, từng lớp

```
XES (XML 728 MB) → Parquet (items, events) → dbt trên DuckDB (staging → intermediate → marts) → metrics.json, app, Power BI
```

- **XES** là chuẩn IEEE cho event log, dạng XML: `<trace>` = case, `<event>` = sự kiện.
- **`ingest.py`** đọc kiểu *streaming* bằng `lxml.iterparse`: đọc đến đâu xử lý đến đó, xong
  một trace thì xóa khỏi bộ nhớ. Nhờ vậy file 728 MB chạy trong khoảng 35 giây mà RAM không tăng.
- **Parquet** = định dạng lưu theo cột, nén tốt, đọc nhanh. DuckDB đọc thẳng Parquet.
- **DuckDB** = cơ sở dữ liệu phân tích chạy ngay trong Python, không cần server.
- **dbt** = công cụ viết SQL thành các "model" có thứ tự, có test, có tài liệu và sơ đồ
  lineage. `ref('stg_events')` nghĩa là "model này phụ thuộc model kia", dbt tự xếp thứ tự chạy.
  - *staging*: đổi tên cột, làm sạch, không có logic kinh doanh.
  - *intermediate*: tính mốc thời gian, variant, xung đột SoD.
  - *marts*: bảng cuối để người dùng (app, Power BI) đọc.
- **Seed** = file CSV nhỏ dbt nạp thành bảng. Quy tắc kinh doanh để ở seed thì người không
  biết code cũng sửa được.
- **Macro `kpi_columns()`**: định nghĩa KPI một lần, dùng ở mọi bảng `kpi_*`, nên "tỷ lệ sạch"
  ở bảng theo tháng và bảng theo nhà cung cấp chắc chắn cùng một công thức.

**Tự kiểm tra:** Vì sao không viết tất cả trong một notebook pandas? (ADR 0001.)

## 6. Kiểm thử: làm sao biết con số đúng

- **dbt data tests (45)**: khóa không trùng, không rỗng, mọi activity đều có trong catalogue,
  không mất item nào khi join, tỷ lệ nằm trong 0 đến 1, item sạch không mang cờ lỗi.
- **pytest (35)**: chạy toàn bộ pipeline trên **fixture 11 item tự tạo**. Mỗi item được thiết kế
  để kích hoạt đúng một quy tắc, và kết quả được tính tay trước khi viết SQL. Ví dụ thời gian
  thanh toán của 8 item đã trả là 5, 9, 10, 14, 15, 20, 30, 40 ngày nên trung vị phải là 14,5.
- **README test**: mọi con số trong README phải khớp `reports/metrics.json`.
- **Reproduce workflow**: GitHub Actions tải dữ liệu thật, chạy lại, so từng con số.

**Bài tập tay (làm không nhìn code):** viết SQL tính `invoice_before_po_rate` từ bảng
`fct_items`. Gợi ý: chỉ lấy `in_scope`, mẫu số là item `expects_invoice`.

## 7. Những điểm dữ liệu "bẫy" mà bạn nên kể khi phỏng vấn

1. Tài liệu ghi khóa `Doc. Category name` nhưng file thật là `Purch. Doc. Category name`;
   bản profile của bước ingest phát hiện ra (ADR 0002).
2. `Change Approval for Purchase Order` có ở 100% item 2-way, nên nó là bước duyệt bình thường,
   không phải làm lại (ADR 0003). Đây là ví dụ "để dữ liệu sửa giả định của mình".
3. Có ngày 1948, 2020: 88 item bị loại khỏi KPI và con số này được công khai (ADR 0004).
4. Số tiền bị nhân một hệ số cố định để ẩn danh: chỉ nói **tỷ lệ giá trị**, không nói euro.
5. 99,6% item thuộc một mã công ty, nên phân tích theo spend area và nhà cung cấp.
6. Thời gian từ hóa đơn đến thanh toán dài có thể do **điều khoản thanh toán** (ví dụ 60 ngày),
   log không có dữ liệu này. Không vội gọi là "nút cổ chai".

## 8. Từ vựng tiếng Đức nên biết (phỏng vấn ở Erlangen, Nürnberg)

| Tiếng Đức | Nghĩa |
|---|---|
| Bestellung, Bestellanforderung (BANF) | Đơn mua hàng, yêu cầu mua |
| Wareneingang (WE) | Nhận hàng |
| Rechnungseingang, Rechnungsprüfung | Nhận hóa đơn, kiểm tra hóa đơn |
| Dreiwegeabgleich | 3-way match |
| Funktionstrennung | Phân tách nhiệm vụ (SoD) |
| Zahlungssperre | Chặn thanh toán |
| Nacharbeit | Làm lại |
| Lieferant | Nhà cung cấp |
| Einkauf | Phòng mua hàng |

## 9. Bạn tự làm gì, AI làm gì (nói thật khi được hỏi)

Claude Code viết phần lớn code theo yêu cầu. Phần của bạn, và là thứ bạn phải nắm vững:
câu hỏi kinh doanh, định nghĩa từng quy tắc, đọc và duyệt mỗi pull request, kiểm tra kết quả
có hợp lý không, và kết luận cho người quản lý. Cách nói gợi ý: *"I used Claude Code as a
pair programmer. I owned the questions, the rule definitions and the validation; every
number is tested against hand-calculated cases."*

## 10. Đi qua một dòng hàng thật từ đầu đến cuối

Dòng hàng `4507001369_00010` (luồng 3-way, hóa đơn trước GR; nhóm Trading & End Products):

| # | Bước | Ai làm | Thời điểm (UTC) |
|---|---|---|---|
| 1 | Vendor creates invoice | NONE (phía nhà cung cấp) | 2017-12-04 |
| 2 | Create Purchase Order Item | user_134 | 2018-01-08 |
| 3 | Record Goods Receipt | batch_02 | 2018-01-11 |
| 4 | Record Invoice Receipt | user_007 | 2018-01-11 |
| 5 | Clear Invoice | user_002 | 2018-01-25 |

Đọc như một người kiểm soát:
- Hóa đơn đề ngày **34 ngày trước** khi có đơn hàng, nên `invoice_before_po = true`, item này
  **không sạch** dù không có bước làm lại nào. Đây là kiểu "mua trước, hợp thức hóa sau".
- Nhà cung cấp là `vendorID_0550`, nhà cung cấp chiếm khoảng một phần ba tất cả ca hóa đơn
  trước đơn hàng. Một ca lẻ thì là sai sót; cả nghìn ca cùng một nhà cung cấp là một **thói quen
  mua hàng** nên sửa bằng hợp đồng khung.
- Ba người khác nhau tạo đơn, nhập hóa đơn và thanh toán, còn nhận hàng là tác vụ tự động: không
  có xung đột SoD.
- Từ đơn hàng đến thanh toán mất 17 ngày, nhanh hơn trung vị 77 ngày.

Tự làm: viết truy vấn SQL lấy đúng bảng trên từ `fct_events`.

## 11. Phân tích chi tiêu và danh sách theo dõi nhà cung cấp

- **Phân loại ABC (Pareto):** xếp nhà cung cấp theo giá trị đơn hàng. Nhóm A là những nhà cung
  cấp tạo thành 80% giá trị đầu tiên, B là 15% tiếp theo, C là phần còn lại. Ở đây 222 trên
  1.972 nhà cung cấp là nhóm A. Ý nghĩa: phòng mua hàng nên dồn sức đàm phán vào nhóm A.
- **Spend class:** PR là hàng phục vụ sản xuất (nguyên liệu, bao bì), NPR là hàng không phục vụ
  sản xuất (dịch vụ, văn phòng). PR chiếm khoảng 70% giá trị.
- **Điểm rủi ro nhà cung cấp (0 đến 100):** cộng có trọng số ba tín hiệu đo được trong log:
  hóa đơn trước đơn hàng (50%), làm lại (30%), phải gỡ chặn thanh toán (20%). Mỗi tín hiệu được
  quy về thang 0 đến 1 giữa nhà cung cấp thấp nhất và cao nhất. Chỉ chấm nhà cung cấp có ít nhất
  30 dòng hàng có hóa đơn, để một nhà cung cấp nhỏ có 1 ca xấu không đứng đầu do may rủi.
  Trọng số và ngưỡng là biến dbt nên đổi được trong một chỗ.
- Vì sao **không** có tỷ giá ECB, chênh lệch giá (PPV) hay giao hàng đúng hạn như dự án cũ:
  log thật không có các dữ liệu đó (ADR 0006). Nói được điều này khi phỏng vấn là điểm cộng:
  bạn biết giới hạn của dữ liệu.

**Tự kiểm tra:** Vì sao dùng thang min-max thay vì phần trăm thứ hạng (percentile)? Gợi ý: phần
lớn nhà cung cấp có tỷ lệ hóa đơn trước đơn hàng bằng 0, nên với percentile một nhà cung cấp chỉ
1,7% đã bị đẩy lên rất cao, còn nhà cung cấp 96% không nổi bật hơn bao nhiêu.

## 12. "Grain" (độ hạt) và lỗi đếm trùng khi join

Trước khi viết SQL, luôn hỏi: **một dòng của bảng này là gì?** Một dòng `fct_items` là một dòng
hàng; một dòng `fct_events` là một sự kiện. Một dòng hàng thuê nhà có 12 lần nhận hàng. Nếu join
`fct_events` với `fct_items` rồi `sum(item_value_units)`, giá trị bị cộng 12 lần. Vì vậy giá trị
chỉ được cộng trên `fct_items`, và test `assert_no_items_lost` / `assert_no_events_lost` kiểm tra
join không làm mất hay nhân bản dòng. Định nghĩa đầy đủ mọi KPI nằm trong `docs/METRICS.md`.
