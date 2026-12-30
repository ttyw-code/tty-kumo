const _UUIDPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 判断字符串是否为标准 8-4-4-4-12 格式的 UUID */
export function isUUID(value: string): boolean {
  return _UUIDPattern.test(value);
}

/** 生成 v4 UUID；优先用 crypto.randomUUID，降级到 crypto.getRandomValues 手动拼装 */
export const generateUuid = (function (): () => string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID.bind(crypto);
  }

  const _data = new Uint8Array(16);
  const _hex: string[] = [];
  for (let i = 0; i < 256; i++) {
    _hex.push(i.toString(16).padStart(2, '0'));
  }

  return function generateUuid(): string {
    // 获取数据
    crypto.getRandomValues(_data);

    // 设置版本号位
    _data[6] = (_data[6] & 0x0f) | 0x40;
    _data[8] = (_data[8] & 0x3f) | 0x80;

    // 拼接为字符串
    let i = 0;
    let result = '';
    result += _hex[_data[i++]];
    result += _hex[_data[i++]];
    result += _hex[_data[i++]];
    result += _hex[_data[i++]];
    result += '-';
    result += _hex[_data[i++]];
    result += _hex[_data[i++]];
    result += '-';
    result += _hex[_data[i++]];
    result += _hex[_data[i++]];
    result += '-';
    result += _hex[_data[i++]];
    result += _hex[_data[i++]];
    result += '-';
    result += _hex[_data[i++]];
    result += _hex[_data[i++]];
    result += _hex[_data[i++]];
    result += _hex[_data[i++]];
    result += _hex[_data[i++]];
    result += _hex[_data[i++]];
    return result;
  };
})();
