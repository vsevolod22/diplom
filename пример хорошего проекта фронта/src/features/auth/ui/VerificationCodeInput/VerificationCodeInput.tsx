import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { REGEXP_ONLY_DIGITS } from 'input-otp';
import { RECOVERY_CODE_LENGTH, RECOVERY_CODE_SLOT_INDEXES } from '../../model/utils/recovery-code';

interface VerificationCodeInputProps {
  code: string;
  hasError: boolean;
  onChange: (value: string) => void;
}

/**
 * Отрисовывает поле ввода кода восстановления с отдельными слотами и подсветкой ошибки.
 * @param code Текущее значение кода восстановления.
 * @param hasError Признак ошибки для отображения состояния слотов.
 * @param onChange Коллбек обновления введенного кода.
 * @returns OTP-поле для ввода кода восстановления.
 */
export const VerificationCodeInput = ({
  code,
  hasError,
  onChange,
}: VerificationCodeInputProps) => (
  <div className="flex w-full justify-center">
    <InputOTP
      maxLength={RECOVERY_CODE_LENGTH}
      value={code}
      onChange={onChange}
      pattern={REGEXP_ONLY_DIGITS}
      containerClassName="w-full gap-2 sm:gap-3 max-sm:justify-between sm:justify-center"
    >
      <InputOTPGroup className="w-full gap-2 sm:gap-3">
        {RECOVERY_CODE_SLOT_INDEXES.map((slotIndex) => (
          <InputOTPSlot
            key={slotIndex}
            index={slotIndex}
            className={cn('h-12 w-12 sm:h-14 sm:w-14', hasError && 'border-danger')}
          />
        ))}
      </InputOTPGroup>
    </InputOTP>
  </div>
);
