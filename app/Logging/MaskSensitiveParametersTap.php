<?php

namespace App\Logging;

use Illuminate\Log\Logger;

class MaskSensitiveParametersTap
{
    public function __invoke(Logger $logger): void
    {
        $logger->getLogger()->pushProcessor(new MaskSensitiveParameters);
    }
}
