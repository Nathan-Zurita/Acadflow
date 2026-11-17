<?php

test('a sessão permanece válida por um ano e não expira ao fechar o navegador', function () {
    expect(config('session.lifetime'))->toBe(525600)
        ->and(config('session.expire_on_close'))->toBeFalse();
});
