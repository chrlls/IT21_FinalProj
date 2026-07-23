<?php

namespace App\Logging;

use Monolog\LogRecord;

class MaskSensitiveParameters
{
    private array $sensitiveKeys = [
        'password',
        'password_confirmation',
        'current_password',
    ];

    public function __invoke(LogRecord $record): LogRecord
    {
        $filtered = $record->context;

        foreach ($this->sensitiveKeys as $key) {
            if (array_key_exists($key, $filtered)) {
                $filtered[$key] = '******';
            }
        }

        return $record->with(context: $filtered);
    }
}
