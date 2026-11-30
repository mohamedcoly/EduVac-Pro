<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SchoolSubscription extends Model
{
    protected $fillable = ['school_id', 'plan', 'price_fcfa', 'status', 'starts_at', 'ends_at', 'payment_provider', 'provider_reference'];

    protected function casts(): array
    {
        return ['starts_at' => 'datetime', 'ends_at' => 'datetime'];
    }

    public function school(): BelongsTo
    {
        return $this->belongsTo(School::class);
    }

    public function isUsable(): bool
    {
        return in_array($this->status, ['trial', 'active'], true)
            && ($this->ends_at === null || $this->ends_at->isFuture());
    }
}
