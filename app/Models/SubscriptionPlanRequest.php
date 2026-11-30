<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SubscriptionPlanRequest extends Model
{
    protected $fillable = ['school_id', 'requested_by', 'plan', 'price_fcfa', 'billing_period', 'status', 'message'];

    public function school(): BelongsTo { return $this->belongsTo(School::class); }
    public function requester(): BelongsTo { return $this->belongsTo(User::class, 'requested_by'); }
}
