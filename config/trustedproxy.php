<?php

return [
    'proxies' => '127.0.0.1',
    'headers' => Illuminate\Http\Request::HEADER_X_FORWARDED_FOR |
                 Illuminate\Http\Request::HEADER_X_FORWARDED_HOST |
                 Illuminate\Http\Request::HEADER_X_FORWARDED_PORT |
                 Illuminate\Http\Request::HEADER_X_FORWARDED_PROTO,
];
