"""Immutable voucher face-value accounting based on the current session quote.

A voucher grants a session without collecting QRIS/cash at redemption.
Accounting intentionally separates *nilai sesi voucher* from cash receipts.
"""
def normalized_discount(kind='none', value=0):
    kind = str(kind or 'none').strip().lower()
    if kind not in ('none', 'nominal', 'percent'):
        raise ValueError('Jenis diskon voucher tidak valid.')
    if value in (None, ''):
        value = 0
    if isinstance(value, bool):
        raise ValueError('Nominal diskon harus angka bulat.')
    try:
        number = int(value)
    except (ValueError, TypeError):
        raise ValueError('Nominal diskon harus angka bulat.')
    if str(value).strip() not in (str(number), ''):
        raise ValueError('Diskon tidak boleh memiliki pecahan.')
    if not 0 <= number <= 999999999999:
        raise ValueError('Diskon voucher harus positif dan tidak melebihi batas.')
    if kind == 'percent' and number > 100:
        raise ValueError('Diskon voucher persen maksimal 100%.')
    if kind == 'none' and number != 0:
        raise ValueError('Voucher tanpa diskon harus bernilai 0.')
    return kind, number


def voucher_quote(voucher, session_price):
    kind, value = normalized_discount(
        voucher.get('discount_type', 'none'), voucher.get('discount_value', 0)
    )
    price = max(0, int(session_price))
    reduction = ((price * value) // 100 if kind == 'percent'
                 else min(price, value) if kind == 'nominal' else 0)
    return {
        'voucher_face_value_idr': price - reduction,
        'voucher_discount_idr': reduction,
        'voucher_list_price_idr': price,
        'voucher_discount_type': kind,
        'voucher_discount_value': value,
    }
