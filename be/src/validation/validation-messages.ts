import { ValidationError } from 'class-validator';

/** Translate class-validator's default English constraints while leaving unknown/custom messages intact. */
export function validationMessage(message: string): string {
  return message
    .replace(/ must be a string\.?$/i, ' phải là chuỗi')
    .replace(/ must be an array\.?$/i, ' phải là mảng')
    .replace(/ must be an object\.?$/i, ' phải là đối tượng')
    .replace(/ must be a number conforming to the specified constraints\.?$/i, ' phải là số hợp lệ')
    .replace(/ must be an integer number\.?$/i, ' phải là số nguyên')
    .replace(/ must be a boolean value\.?$/i, ' phải là giá trị đúng/sai')
    .replace(/ must be a date instance\.?$/i, ' phải là ngày hợp lệ')
    .replace(/ must be an email\.?$/i, ' phải là email hợp lệ')
    .replace(/ should not be empty\.?$/i, ' không được để trống')
    .replace(/ must be one of the following values: (.+)\.?$/i, ' phải là một trong các giá trị: $1')
    .replace(/ must be longer than or equal to (\d+) characters\.?$/i, ' phải có ít nhất $1 ký tự')
    .replace(/ must be shorter than or equal to (\d+) characters\.?$/i, ' không được dài quá $1 ký tự')
    .replace(/ must not be less than ([-\d.]+)\.?$/i, ' phải lớn hơn hoặc bằng $1')
    .replace(/ must not be greater than ([-\d.]+)\.?$/i, ' phải nhỏ hơn hoặc bằng $1')
    .replace(/ must be a valid ISO 8601 date string\.?$/i, ' phải là ngày hợp lệ theo ISO 8601')
    .replace(/ must be a valid uuid\.?$/i, ' phải là UUID hợp lệ');
}

export function validationMessages(errors: ValidationError[]): string[] {
  const messages: string[] = [];
  const collect = (error: ValidationError) => {
    for (const message of Object.values(error.constraints ?? {})) messages.push(validationMessage(message));
    error.children?.forEach(collect);
  };
  errors.forEach(collect);
  return messages;
}
